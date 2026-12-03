"""SEFAZ certificate materialization with synthetic bytes; no cloud, certificate or password is real."""
import base64
import contextlib
import hashlib
import importlib.util
import io
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import preflight
import test_preflight

spec = importlib.util.spec_from_file_location("sefaz_secrets", HERE / "sefaz-secrets.py")
sefaz = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sefaz)

CERTIFICATE = b"\x30\x82" + b"synthetic-not-a-certificate" * 8
PASSWORD = "synthetic only: pass word #1"
ROOTS = b"-----BEGIN CERTIFICATE-----\nc3ludGhldGlj\n-----END CERTIFICATE-----\n"


def manifest(**changes):
    value = {"schemaVersion": 1, "projectId": "parsero-prod-20261022", "enabled": False, "autoAcknowledge": False, "uf": "35",
             "certificateSecretId": "longbeach-sefaz-a1-pfx", "certificateVersion": "1",
             "passwordSecretId": "longbeach-sefaz-a1-password", "passwordVersion": "2", "trustedRootsSha256": None}
    value.update(changes)
    return value


def application():
    result = test_preflight.config()
    result["Messaging"] = {"Enabled": False, "BridgeSecret": "synthetic-private-shared-key-32-characters"}
    return result


class Response:
    headers = {"Metadata-Flavor": "Google"}

    def __init__(self, body):
        self.body = body

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False

    def read(self, size):
        return json.dumps(self.body).encode()[:size]


class Opener:
    def __init__(self, secrets, returned_version=None):
        self.secrets, self.returned_version, self.calls = secrets, returned_version, []

    def open(self, request, **kwargs):
        url = request.full_url
        self.calls.append(url)
        if url.startswith("http://metadata.google.internal/"):
            return Response({"access_token": "synthetic-identity-token"})
        assert url.startswith("https://secretmanager.googleapis.com/v1/projects/parsero-prod-20261022/secrets/")
        secret_id, _, version = url.removesuffix(":access").split("/")[-3:]
        name = "projects/123/secrets/%s/versions/%s" % (secret_id, self.returned_version or version)
        return Response({"name": name, "payload": {"data": base64.b64encode(self.secrets[secret_id]).decode()}})


def opener(**kwargs):
    return Opener({"longbeach-sefaz-a1-pfx": CERTIFICATE, "longbeach-sefaz-a1-password": (PASSWORD + "\n").encode()}, **kwargs)


class ManifestTests(unittest.TestCase):
    def test_only_numbered_dedicated_secrets_and_manual_acknowledgement_are_admitted(self):
        self.assertEqual(sefaz.checked_manifest(manifest()), manifest())
        sefaz.checked_manifest(manifest(enabled=True, trustedRootsSha256="a" * 64))
        for key, value in (("certificateVersion", "latest"), ("passwordVersion", "0"), ("projectId", "other"),
                           ("certificateSecretId", "longbeach-jwt"), ("passwordSecretId", "longbeach-sefaz-a1-pfx"),
                           ("autoAcknowledge", True), ("enabled", "true"), ("uf", "SP"), ("trustedRootsSha256", "abc")):
            with self.subTest(key=key), self.assertRaises(preflight.Refused):
                sefaz.checked_manifest(manifest(**{key: value}))
        with self.assertRaises(preflight.Refused):
            sefaz.checked_manifest({**manifest(), "certificatePassword": "never-here"})

    def test_password_loses_only_one_trailing_newline(self):
        for raw, expected in ((b" a b ", " a b "), (b"abc\n", "abc"), (b"abc\r\n", "abc")):
            self.assertEqual(sefaz.checked_password(raw), expected)
        for raw in (b"", b"\n", b"abc\n\n", b"a\nb", b"a\x00b", b"\xff\xfe"):
            with self.subTest(raw=raw), self.assertRaises((preflight.Refused, UnicodeDecodeError)):
                sefaz.checked_password(raw)

    def test_secret_that_is_not_pkcs12_and_unexpected_version_or_redirect_are_refused(self):
        with self.assertRaisesRegex(preflight.Refused, "not_pkcs12"):
            sefaz.checked_certificate(PASSWORD.encode() * 10)
        with self.assertRaisesRegex(preflight.Refused, "version_changed"):
            sefaz.fetch_secret(opener(returned_version="9"), "token", "longbeach-sefaz-a1-pfx", "1")
        with self.assertRaises(preflight.Refused):
            sefaz.NoRedirect().redirect_request(None, None, 302, "moved", {}, "https://evil.invalid")


class MaterializationTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        root = Path(temporary.name)
        self.app = root / "appsettings.Production.json"
        self.directory = root / "sefaz"
        self.manifest = root / "sefaz-bootstrap.json"
        self.roots = root / "roots.pem"
        self.app.write_text(json.dumps(application()))
        self.roots.write_bytes(ROOTS)
        for target, name, value in ((sefaz, "APP_CONFIG", self.app), (sefaz, "HOST_DIRECTORY", self.directory),
                                    (sefaz, "MANIFEST", self.manifest), (sefaz, "TRUSTED_ROOTS", self.roots)):
            self.patch(target, name, value)
        # Ownership needs root; modes and contents are checked for real.
        self.owner = self.patch(sefaz.os, "fchown")
        self.directory_owner = self.patch(sefaz.os, "chown")
        self.patch(sefaz.os, "geteuid", return_value=0)
        self.patch(preflight, "secure_file")

    def patch(self, target, name, *value, **kwargs):
        patcher = patch.object(target, name, *value, **kwargs)
        result = patcher.start()
        self.addCleanup(patcher.stop)
        return result

    def run_script(self, fake=None):
        output = io.StringIO()
        with patch.object(sefaz, "build_opener", return_value=fake or opener()), contextlib.redirect_stdout(output):
            sefaz.main()
        self.assertNotIn(PASSWORD, output.getvalue())
        return json.loads(output.getvalue())

    def section(self):
        return json.loads(self.app.read_text()).get("Integrations", {}).get("SefazDfe")

    def test_without_manifest_directory_exists_empty_and_nothing_is_fetched(self):
        fake = opener()
        self.assertEqual(self.run_script(fake)["status"], "sefaz_not_configured")
        self.assertEqual(fake.calls, [])
        self.assertEqual(self.directory.stat().st_mode & 0o777, 0o750)
        self.assertEqual(list(self.directory.iterdir()), [])
        self.directory_owner.assert_called_with(self.directory, 0, 1654)
        self.assertEqual(json.loads(self.app.read_text()), application())

    def test_prepared_but_disabled_keeps_other_configuration_and_private_modes(self):
        self.manifest.write_text(json.dumps(manifest()))
        result = self.run_script()
        self.assertFalse(result["capture_enabled"])
        self.assertFalse(self.section()["Enabled"])
        self.assertFalse(self.section()["AutoAcknowledge"])
        self.assertEqual(self.section()["Uf"], "35")
        self.assertEqual(self.section()["CertificatePath"], "/run/secrets/sefaz/a1.pfx")
        self.assertEqual(self.section()["CertificatePassword"], PASSWORD)
        self.assertEqual(self.section()["TrustedRootsPath"], "")
        merged = json.loads(self.app.read_text())
        merged["Integrations"].pop("SefazDfe")
        self.assertEqual(merged, application())
        certificate = self.directory / "a1.pfx"
        self.assertEqual(certificate.read_bytes(), CERTIFICATE)
        self.assertEqual(certificate.stat().st_mode & 0o777, 0o440)
        self.assertEqual(self.app.stat().st_mode & 0o777, 0o640)
        for call in self.owner.call_args_list:
            self.assertEqual(call.args[1:], (0, 1654))
        self.assertEqual([p.name for p in self.directory.iterdir()], ["a1.pfx"])

    def test_enabled_with_pinned_roots_keeps_the_mounted_directory(self):
        self.manifest.write_text(json.dumps(manifest(enabled=True, trustedRootsSha256=hashlib.sha256(ROOTS).hexdigest())))
        self.run_script()
        inode = self.directory.stat().st_ino
        result = self.run_script()
        self.assertEqual(self.directory.stat().st_ino, inode)
        self.assertTrue(result["capture_enabled"])
        self.assertTrue(self.section()["Enabled"])
        self.assertEqual(self.section()["TrustedRootsPath"], "/run/secrets/sefaz/icp-brasil.pem")
        self.assertEqual((self.directory / "icp-brasil.pem").read_bytes(), ROOTS)

    def test_removing_the_manifest_removes_certificate_and_password(self):
        self.manifest.write_text(json.dumps(manifest(enabled=True)))
        self.run_script()
        self.manifest.unlink()
        self.run_script()
        self.assertIsNone(self.section())
        self.assertNotIn(PASSWORD, self.app.read_text())
        self.assertEqual(list(self.directory.iterdir()), [])

    def test_any_failure_leaves_capture_off_without_certificate(self):
        self.manifest.write_text(json.dumps(manifest(enabled=True)))
        self.run_script()
        for fake, changes in ((opener(returned_version="9"), {}), (None, {"trustedRootsSha256": "b" * 64})):
            self.manifest.write_text(json.dumps(manifest(enabled=True)))
            self.run_script()
            self.manifest.write_text(json.dumps(manifest(enabled=True, **changes)))
            with self.assertRaises(preflight.Refused):
                self.run_script(fake)
            self.assertIsNone(self.section())
            self.assertNotIn(PASSWORD, self.app.read_text())
            self.assertEqual(list(self.directory.iterdir()), [])


class WiringTests(unittest.TestCase):
    def test_unit_runs_after_both_writers_and_cannot_block_the_runtime(self):
        unit = (HERE / "longbeach-sefaz-secrets.service").read_text().splitlines()
        self.assertIn("Requires=longbeach-secrets.service longbeach-whatsapp-secrets.service", unit)
        self.assertIn("After=network-online.target longbeach-secrets.service longbeach-whatsapp-secrets.service", unit)
        self.assertIn("ExecStartPre=/usr/bin/install -d -o root -g 1654 -m 0750 /run/longbeach/sefaz", unit)
        self.assertIn("TimeoutStartSec=120", unit)
        self.assertIn("ReadWritePaths=/run/longbeach", unit)
        runtime = (HERE / "longbeach-runtime.service").read_text().splitlines()
        self.assertIn("Wants=longbeach-sefaz-secrets.service", runtime)
        self.assertIn("After=longbeach-sefaz-secrets.service", runtime)
        self.assertNotIn("Requires=longbeach-sefaz-secrets.service", runtime)

    @unittest.skipUnless(shutil.which("docker"), "Docker CLI not installed")
    def test_api_alone_mounts_the_directory_read_only_without_creating_it(self):
        values = test_preflight.environment()
        values["CADDY_CONFIG"] = str(HERE / "Caddyfile.certificate")
        with tempfile.TemporaryDirectory() as temporary:
            path = Path(temporary) / "runtime.env"
            path.write_text("\n".join(k + "=" + v for k, v in values.items()))
            result = subprocess.run(["docker", "compose", "--env-file", str(path), "-f", str(HERE / "compose.yaml"), "config", "--format", "json"],
                                    check=True, capture_output=True, text=True, timeout=30)
        services = json.loads(result.stdout)["services"]
        mounts = {name: [v for v in service.get("volumes", []) if v["source"] == "/run/longbeach/sefaz"] for name, service in services.items()}
        self.assertEqual([name for name, found in mounts.items() if found], ["api"])
        self.assertEqual(mounts["api"][0]["target"], "/run/secrets/sefaz")
        self.assertTrue(mounts["api"][0]["read_only"])
        self.assertEqual(mounts["api"][0]["bind"], {"create_host_path": False})
        self.assertFalse(any("Sefaz" in name for name in services["api"]["environment"]))


if __name__ == "__main__":
    unittest.main()
