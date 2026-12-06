using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace LongBeach.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class BarShoppingList : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "bar_shopping_items",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    Kind = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    Description = table.Column<string>(type: "character varying(160)", maxLength: 160, nullable: false),
                    Details = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: true),
                    Urgent = table.Column<bool>(type: "boolean", nullable: false),
                    ActorId = table.Column<Guid>(type: "uuid", nullable: false),
                    State = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    ResolvedById = table.Column<Guid>(type: "uuid", nullable: true),
                    ResolvedAtUtc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    Version = table.Column<int>(type: "integer", nullable: false),
                    CreatedAtUtc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    UpdatedAtUtc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_bar_shopping_items", x => x.Id);
                    table.CheckConstraint("CK_bar_shopping_item", "\"Kind\" IN ('Purchase','Service') AND \"State\" IN ('Open','Done','Removed')");
                    table.ForeignKey(
                        name: "FK_bar_shopping_items_users_ActorId",
                        column: x => x.ActorId,
                        principalTable: "users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_bar_shopping_items_users_ResolvedById",
                        column: x => x.ResolvedById,
                        principalTable: "users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_bar_shopping_items_ActorId",
                table: "bar_shopping_items",
                column: "ActorId");

            migrationBuilder.CreateIndex(
                name: "IX_bar_shopping_items_ResolvedById",
                table: "bar_shopping_items",
                column: "ResolvedById");

            migrationBuilder.CreateIndex(
                name: "IX_bar_shopping_items_State_ResolvedAtUtc",
                table: "bar_shopping_items",
                columns: new[] { "State", "ResolvedAtUtc" });

            // Entries are settled or marked removed, never deleted by the runtime.
            migrationBuilder.Sql("""
                DO $$ DECLARE role_name text; BEGIN
                    EXECUTE format('REVOKE ALL ON TABLE %I.bar_shopping_items FROM PUBLIC', current_schema());
                    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='longbeach_runtime') THEN
                        EXECUTE format('GRANT SELECT, INSERT, UPDATE ON TABLE %I.bar_shopping_items TO longbeach_runtime', current_schema());
                        EXECUTE format('REVOKE DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE %I.bar_shopping_items FROM longbeach_runtime', current_schema());
                    END IF;
                    FOREACH role_name IN ARRAY ARRAY['longbeach_whatsapp_runtime','longbeach_whatsapp_bridge'] LOOP
                        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname=role_name) THEN
                            EXECUTE format('REVOKE ALL ON TABLE %I.bar_shopping_items FROM %I', current_schema(), role_name);
                        END IF;
                    END LOOP;
                END $$;
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // Never discard what the team wrote down on a rollback.
            migrationBuilder.Sql("""
                DO $$ BEGIN
                    IF EXISTS (SELECT 1 FROM bar_shopping_items) THEN
                        RAISE EXCEPTION 'bar_shopping_items has content; rollback refused';
                    END IF;
                END $$;
                """);

            migrationBuilder.DropTable(
                name: "bar_shopping_items");
        }
    }
}
