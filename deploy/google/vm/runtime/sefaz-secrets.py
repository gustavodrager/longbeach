#!/usr/bin/env python3
"""Materialize the SEFAZ A1 certificate from numbered Secret Manager versions, never logging its contents.

Every run starts from "capture off": a failure leaves the API able to start without the integration.
"""
import base64
import copy
import hashlib
import json
import os
from pathlib import Path
import re
import sys
import tempfile
from urllib.request import HTTPRedirectHandler, Request, build_opener
import preflight

MANIFEST = Path("/etc/longbeach/sefaz-bootstrap.json")
TRUSTED_ROOTS = Path("/etc/longbeach/sefaz-icp-brasil.pem")
PROJECT = "parsero-prod-20261022"
APP_CONFIG = preflight.SECRET_ROOT / "appsettings.Production.json"
HOST_DIRECTORY = preflight.SECRET_ROOT / "sefaz"
CONTAINER_DIRECTORY = "/run/secrets/sefaz"
CERTIFICATE_NAME = "a1.pfx"
ROOTS_NAME = "icp-brasil.pem"
API_GID = 1654
MANIFEST_KEYS = {"schemaVersion", "projectId", "enabled", "autoAcknowledge", "uf", "certificateSecretId",
                 "certificateVersion", "passwordSecretId", "passwordVersion", "trustedRootsSha256"}


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, request, fp, code, message, headers, new_url):
        raise preflight.Refused("sefaz_secret_redirect_refused")


def checked_manifest(value):
    preflight.require(isinstance(value, dict) and set(value) == MANIFEST_KEYS, "sefaz_manifest_invalid")
    preflight.require(value["schemaVersion"] == 1 and value["projectId"] == PROJECT, "sefaz_project_changed")
    for kind in ("certificate", "password"):
        preflight.require(isinstance(value[kind + "SecretId"], str)
                          and re.fullmatch(r"longbeach-sefaz-[a-z0-9-]+", value[kind + "SecretId"]) is not None
                          and re.fullmatch(r"[1-9][0-9]*", str(value[kind + "Version"])) is not None, "sefaz_secret_reference_invalid")
    preflight.require(value["certificateSecretId"] != value["passwordSecretId"], "sefaz_secrets_must_be_distinct")
    # Automatic acknowledgement is an event sent to SEFAZ; enabling it needs a reviewed change.
    preflight.require(type(value["enabled"]) is bool and value["autoAcknowledge"] is False, "sefaz_feature_flag_invalid")
    preflight.require(isinstance(value["uf"], str) and re.fullmatch(r"[0-9]{2}", value["uf"]) is not None, "sefaz_uf_invalid")
    roots = value["trustedRootsSha256"]
    preflight.require(roots is None or isinstance(roots, str) and re.fullmatch(r"[a-f0-9]{64}", roots) is not None, "sefaz_roots_hash_invalid")
    return value


def metadata_token(opener):
    request = Request("http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token", headers={"Metadata-Flavor": "Google"})
    with opener.open(request, timeout=15) as response:
        preflight.require(response.headers.get("Metadata-Flavor") == "Google", "metadata_identity_unproven")
        token = json.loads(response.read(65537)).get("access_token")
    preflight.require(isinstance(token, str) and token and not any(c in token for c in "\r\n\x00"), "metadata_token_invalid")
    return token


def fetch_secret(opener, token, secret_id, version):
    suffix = "/secrets/" + secret_id + "/versions/" + str(version)
    request = Request("https://secretmanager.googleapis.com/v1/projects/" + PROJECT + suffix + ":access", headers={"Authorization": "Bearer " + token})
    with opener.open(request, timeout=20) as response:
        body = response.read(131073)
    preflight.require(len(body) <= 131072, "sefaz_secret_too_large")
    payload = json.loads(body)
    preflight.require(isinstance(payload, dict) and payload.get("name", "").endswith(suffix), "sefaz_secret_version_changed")
    data = base64.b64decode(payload["payload"]["data"], validate=True)
    preflight.require(0 < len(data) <= 65536, "sefaz_secret_size_invalid")
    return data


def checked_certificate(data):
    # PKCS#12 is a DER SEQUENCE; this catches a password or a PEM uploaded to the wrong secret.
    preflight.require(len(data) >= 128 and data[0] == 0x30, "sefaz_certificate_not_pkcs12")
    return data


def checked_password(data):
    value = data.decode("utf-8", errors="strict")
    for ending in ("\r\n", "\n"):
        if value.endswith(ending):
            value = value[:-len(ending)]
            break
    preflight.require(0 < len(value) <= 1024 and not any(c in value for c in "\r\n\x00"), "sefaz_password_invalid")
    return value


def read_trusted_roots(expected):
    if expected is None:
        return None
    preflight.require(TRUSTED_ROOTS.is_file() and not TRUSTED_ROOTS.is_symlink(), "sefaz_roots_missing")
    data = TRUSTED_ROOTS.read_bytes()
    preflight.require(hashlib.sha256(data).hexdigest() == expected, "sefaz_roots_changed")
    preflight.require(b"-----BEGIN CERTIFICATE-----" in data and b"PRIVATE KEY" not in data, "sefaz_roots_invalid")
    return data


def merged_application(application, manifest, password):
    result = copy.deepcopy(application)
    integrations = result.setdefault("Integrations", {})
    preflight.require(isinstance(integrations, dict), "integrations_configuration_not_object")
    integrations["SefazDfe"] = {
        "Enabled": manifest["enabled"],
        "AutoAcknowledge": False,
        "Uf": manifest["uf"],
        "CertificatePath": CONTAINER_DIRECTORY + "/" + CERTIFICATE_NAME,
        "CertificatePassword": password,
        "TrustedRootsPath": CONTAINER_DIRECTORY + "/" + ROOTS_NAME if manifest["trustedRootsSha256"] else "",
    }
    return result


def prepare_directory():
    # Compose mounts this directory with create_host_path=false, so it must exist even when unused.
    preflight.require(HOST_DIRECTORY.parent.is_dir() and not HOST_DIRECTORY.parent.is_symlink() and not HOST_DIRECTORY.is_symlink(), "sefaz_directory_invalid")
    HOST_DIRECTORY.mkdir(mode=0o750, exist_ok=True)
    os.chown(HOST_DIRECTORY, 0, API_GID)
    os.chmod(HOST_DIRECTORY, 0o750)
    # Keep the directory inode: a running container holds this mount.
    for entry in HOST_DIRECTORY.iterdir():
        entry.unlink()


def atomic_write(path, data, mode):
    descriptor, temporary = tempfile.mkstemp(prefix=".sefaz-private-", dir=path.parent)
    try:
        os.fchown(descriptor, 0, API_GID)
        os.fchmod(descriptor, mode)
        with os.fdopen(descriptor, "wb") as stream:
            stream.write(data)
            stream.flush()
            os.fsync(stream.fileno())
        os.replace(temporary, path)
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)


def write_application(value):
    preflight.check_application_config(value)
    atomic_write(APP_CONFIG, json.dumps(value).encode("utf-8"), 0o640)


def main():
    preflight.require(os.geteuid() == 0, "root_required")
    prepare_directory()
    preflight.secure_file(APP_CONFIG, API_GID, 0o640)
    application = json.loads(APP_CONFIG.read_text(), object_pairs_hook=preflight.json_object)
    preflight.check_application_config(application)
    integrations = application.get("Integrations")
    if isinstance(integrations, dict) and integrations.pop("SefazDfe", None) is not None:
        write_application(application)
    if not MANIFEST.exists() and not MANIFEST.is_symlink():
        print(json.dumps({"status": "sefaz_not_configured"}))
        return
    preflight.secure_file(MANIFEST, 0, 0o600)
    manifest = checked_manifest(json.loads(MANIFEST.read_text(), object_pairs_hook=preflight.json_object))
    roots = read_trusted_roots(manifest["trustedRootsSha256"])
    opener = build_opener(NoRedirect())
    token = metadata_token(opener)
    certificate = checked_certificate(fetch_secret(opener, token, manifest["certificateSecretId"], manifest["certificateVersion"]))
    password = checked_password(fetch_secret(opener, token, manifest["passwordSecretId"], manifest["passwordVersion"]))
    atomic_write(HOST_DIRECTORY / CERTIFICATE_NAME, certificate, 0o440)
    if roots is not None:
        atomic_write(HOST_DIRECTORY / ROOTS_NAME, roots, 0o440)
    write_application(merged_application(application, manifest, password))
    print(json.dumps({"status": "sefaz_private_configuration_ready", "capture_enabled": manifest["enabled"],
                      "auto_acknowledge": False, "trusted_roots": roots is not None}))


if __name__ == "__main__":
    try:
        main()
    except (preflight.Refused, OSError, ValueError, KeyError, TypeError) as error:
        # Only our own codes or the exception type: messages could echo private values.
        print(json.dumps({"status": "refused", "code": str(error) if isinstance(error, preflight.Refused) else type(error).__name__}), file=sys.stderr)
        sys.exit(1)
