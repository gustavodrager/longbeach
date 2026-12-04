using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace LongBeach.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class MessagingAiReplies : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "AiRepliesEnabled",
                table: "messaging_settings",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<int>(
                name: "ResponseAlertMinutes",
                table: "messaging_settings",
                type: "integer",
                nullable: false,
                defaultValue: 15);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "LastInboundAtUtc",
                table: "messaging_conversations",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "WaitingSinceUtc",
                table: "messaging_conversations",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "messaging_knowledge",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    Title = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    Content = table.Column<string>(type: "character varying(20000)", maxLength: 20000, nullable: false),
                    Approved = table.Column<bool>(type: "boolean", nullable: false),
                    Version = table.Column<int>(type: "integer", nullable: false),
                    CreatedAtUtc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    UpdatedAtUtc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_messaging_knowledge", x => x.Id);
                });

            migrationBuilder.CreateIndex(
                name: "IX_messaging_conversations_WaitingSinceUtc",
                table: "messaging_conversations",
                column: "WaitingSinceUtc");

            // Conversations already waiting for a reply keep their place in the new alert. Same rule as
            // MessagingService.RecordAnswer; imported history never opens a wait, but it can answer one.
            migrationBuilder.Sql("""
                WITH answers AS (
                    SELECT "ConversationId", max("OccurredAtUtc") AS answered_at
                    FROM messaging_messages
                    WHERE "Direction" = 'Outbound' AND "Purpose" IN ('Manual', 'BarStatement')
                        AND "State" IN ('Sent', 'Delivered', 'Read')
                    GROUP BY "ConversationId"
                ), inbound AS (
                    SELECT m."ConversationId", max(m."OccurredAtUtc") AS last_at,
                        min(m."OccurredAtUtc") FILTER (WHERE a.answered_at IS NULL OR m."OccurredAtUtc" > a.answered_at) AS waiting_since
                    FROM messaging_messages m
                    LEFT JOIN answers a ON a."ConversationId" = m."ConversationId"
                    WHERE m."Direction" = 'Inbound' AND NOT m."IsHistory"
                    GROUP BY m."ConversationId"
                )
                UPDATE messaging_conversations c
                SET "LastInboundAtUtc" = i.last_at,
                    "WaitingSinceUtc" = CASE WHEN c."Status" = 'Completed' THEN NULL ELSE i.waiting_since END
                FROM inbound i
                WHERE i."ConversationId" = c."Id";
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // Never discard material written by management on a rollback.
            migrationBuilder.Sql("""
                DO $$ BEGIN
                    IF EXISTS (SELECT 1 FROM messaging_knowledge) THEN
                        RAISE EXCEPTION 'messaging_knowledge has content; rollback refused';
                    END IF;
                END $$;
                """);

            migrationBuilder.DropTable(
                name: "messaging_knowledge");

            migrationBuilder.DropIndex(
                name: "IX_messaging_conversations_WaitingSinceUtc",
                table: "messaging_conversations");

            migrationBuilder.DropColumn(
                name: "AiRepliesEnabled",
                table: "messaging_settings");

            migrationBuilder.DropColumn(
                name: "ResponseAlertMinutes",
                table: "messaging_settings");

            migrationBuilder.DropColumn(
                name: "LastInboundAtUtc",
                table: "messaging_conversations");

            migrationBuilder.DropColumn(
                name: "WaitingSinceUtc",
                table: "messaging_conversations");
        }
    }
}
