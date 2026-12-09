using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
namespace LongBeach.Infrastructure.Persistence.Migrations;

/// <summary>Situação "Pendente" para contatos que ainda não são clientes (aditiva: só amplia a regra de situação).</summary>
[DbContext(typeof(LongBeachDbContext))]
[Migration("20261209120000_CustomerLeadStatus")]
public sealed class CustomerLeadStatus : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        ALTER TABLE customers DROP CONSTRAINT "CK_customer_status";
        ALTER TABLE customers ADD CONSTRAINT "CK_customer_status" CHECK ("Status" IN ('Ativo','Inativo','Pendente') AND "Version" > 0 AND ("MergedIntoId" IS NULL OR "MergedIntoId" <> "Id"));
        """);

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        UPDATE customers SET "Status" = 'Inativo' WHERE "Status" = 'Pendente';
        ALTER TABLE customers DROP CONSTRAINT "CK_customer_status";
        ALTER TABLE customers ADD CONSTRAINT "CK_customer_status" CHECK ("Status" IN ('Ativo','Inativo') AND "Version" > 0 AND ("MergedIntoId" IS NULL OR "MergedIntoId" <> "Id"));
        """);
}
