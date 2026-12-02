using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
namespace LongBeach.Infrastructure.Persistence.Migrations;

/// <summary>Captura de documentos fiscais pela Distribuição DF-e (aditiva; nenhuma tabela existente é alterada).</summary>
[DbContext(typeof(LongBeachDbContext))]
[Migration("20261202140000_SefazDistribution")]
public sealed class SefazDistribution : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        CREATE TABLE fiscal_dfe_sync_state (
            environment smallint NOT NULL, recipient_tax_id char(14) NOT NULL,
            last_nsu bigint NOT NULL DEFAULT 0, max_nsu bigint NOT NULL DEFAULT 0,
            next_allowed_utc timestamptz NULL, last_success_utc timestamptz NULL, last_attempt_utc timestamptz NULL,
            last_status varchar(10) NULL, last_message varchar(255) NULL,
            failure_code varchar(80) NULL, failure_count integer NOT NULL DEFAULT 0,
            PRIMARY KEY(environment, recipient_tax_id),
            CONSTRAINT ck_fiscal_dfe_state_environment CHECK(environment IN (1,2)),
            CONSTRAINT ck_fiscal_dfe_state_nsu CHECK(last_nsu >= 0 AND max_nsu >= 0 AND failure_count >= 0)
        );
        CREATE TABLE fiscal_dfe_documents (
            id uuid PRIMARY KEY, environment smallint NOT NULL, recipient_tax_id char(14) NOT NULL, nsu bigint NOT NULL,
            schema_name varchar(60) NOT NULL, kind varchar(20) NOT NULL, access_key char(44) NULL, event_type varchar(6) NULL,
            issuer_tax_id varchar(14) NULL, issuer_name varchar(160) NULL, issued_at timestamptz NULL,
            total numeric(12,2) NULL, situation varchar(1) NULL,
            content_sha256 char(64) NOT NULL, content bytea NOT NULL, received_at_utc timestamptz NOT NULL,
            received_invoice_id uuid NULL REFERENCES received_invoices("Id") ON DELETE RESTRICT,
            import_error varchar(255) NULL,
            acknowledgement_status varchar(20) NULL, acknowledgement_protocol varchar(20) NULL,
            acknowledged_at_utc timestamptz NULL, acknowledgement_error varchar(255) NULL,
            fetch_attempts integer NOT NULL DEFAULT 0, last_fetch_utc timestamptz NULL,
            CONSTRAINT uq_fiscal_dfe_nsu UNIQUE(environment, recipient_tax_id, nsu),
            CONSTRAINT ck_fiscal_dfe_environment CHECK(environment IN (1,2)),
            CONSTRAINT ck_fiscal_dfe_nsu CHECK(nsu > 0),
            CONSTRAINT ck_fiscal_dfe_kind CHECK(kind IN ('Summary','Invoice','EventSummary','Event','Other')),
            CONSTRAINT ck_fiscal_dfe_acknowledgement CHECK(acknowledgement_status IS NULL OR acknowledgement_status IN ('Registered','Failed'))
        );
        CREATE INDEX ix_fiscal_dfe_access_key ON fiscal_dfe_documents(access_key);
        CREATE INDEX ix_fiscal_dfe_pending ON fiscal_dfe_documents(environment, recipient_tax_id, kind, issued_at DESC)
            WHERE received_invoice_id IS NULL;
        CREATE FUNCTION fiscal_dfe_documents_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
            IF NEW.content IS DISTINCT FROM OLD.content OR NEW.content_sha256 IS DISTINCT FROM OLD.content_sha256
                OR NEW.nsu IS DISTINCT FROM OLD.nsu OR NEW.schema_name IS DISTINCT FROM OLD.schema_name
                OR NEW.environment IS DISTINCT FROM OLD.environment OR NEW.recipient_tax_id IS DISTINCT FROM OLD.recipient_tax_id THEN
                RAISE EXCEPTION 'Documento distribuído pela SEFAZ é imutável.';
            END IF;
            RETURN NEW;
        END $$;
        CREATE TRIGGER trg_fiscal_dfe_documents_immutable BEFORE UPDATE ON fiscal_dfe_documents
            FOR EACH ROW EXECUTE FUNCTION fiscal_dfe_documents_immutable();
        """);

    // Retorno só é permitido antes do primeiro documento recebido; depois disso, reverta apenas o aplicativo.
    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        DO $guard$
        BEGIN
            IF EXISTS (SELECT 1 FROM fiscal_dfe_documents) THEN
                RAISE EXCEPTION 'Documentos da SEFAZ já recebidos. Reverta apenas o aplicativo e preserve os documentos.';
            END IF;
        END $guard$;
        DROP TRIGGER trg_fiscal_dfe_documents_immutable ON fiscal_dfe_documents;
        DROP FUNCTION fiscal_dfe_documents_immutable();
        DROP TABLE fiscal_dfe_documents;
        DROP TABLE fiscal_dfe_sync_state;
        """);
}
