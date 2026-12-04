using LongBeach.Application.Messaging;
using LongBeach.Contracts.Messaging;
using LongBeach.Domain.Messaging;
using LongBeach.Infrastructure.Messaging;
using LongBeach.Infrastructure.Auditing;
using LongBeach.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql;

namespace LongBeach.IntegrationTests;

public sealed class MessagingAiReplyPostgresTests
{
    private sealed class Clock(DateTimeOffset now) : TimeProvider
    {
        public DateTimeOffset Now { get; set; } = now;
        public override DateTimeOffset GetUtcNow() => Now;
    }
    private sealed class Model(MessagingDraft? draft, bool approved) : IMessagingAi
    {
        public int Drafts { get; private set; }
        public string Transcript { get; private set; } = "";
        public bool Configured => true;
        public Task<MessagingAiDecision> DecideAsync(string text, IReadOnlyList<FaqDto> faqs, IReadOnlyList<MessagingActivityDto> activities, CancellationToken ct) =>
            Task.FromResult(new MessagingAiDecision("answer"));
        public Task<MessagingDraft?> DraftAsync(string transcript, IReadOnlyList<MessagingSource> sources, bool autonomous, CancellationToken ct)
        { Drafts++; Transcript = transcript; return Task.FromResult(draft); }
        public Task<bool> ApproveAsync(string reply, IReadOnlyList<MessagingSource> sources, CancellationToken ct) => Task.FromResult(approved);
    }

    private static readonly DateTimeOffset Start = new(2026, 11, 1, 15, 0, 0, TimeSpan.Zero);
    private const string Reply = "Temos estacionamento gratuito para clientes.";

    private static async Task<(MessagingConversation Conversation, MessagingMessage Incoming)> Arrange(
        IsolatedMaterialDatabase isolated, string text, bool aiReplies = true, bool material = true)
    {
        var conversation = new MessagingConversation("5511999990000@s.whatsapp.net", "5511999990000", "Contato fictício");
        conversation.Observe(text, Start, true, false);
        var incoming = new MessagingMessage(conversation.Id, "Inbound", "Customer", text, Start, "Received", "synthetic-input");
        isolated.Context.AddRange(conversation, incoming, new MessagingSettings { BotEnabled = true, AiRepliesEnabled = aiReplies });
        if (material) isolated.Context.Add(new MessagingKnowledge { Title = "Estacionamento", Content = "Estacionamento gratuito para clientes.", Approved = true });
        await isolated.Context.SaveChangesAsync();
        return (conversation, incoming);
    }
    private static (MessagingService Service, MessagingAutomation Automation) Build(IsolatedMaterialDatabase isolated, IMessagingAi ai, Clock clock)
    {
        var service = new MessagingService(isolated.Context, clock);
        var context = new MessagingContextService(isolated.Context, service, null!, clock);
        return (service, new(isolated.Context, service, context, ai, new MessagingAssistant(isolated.Context, ai), new MessagingScheduleGate(), clock));
    }
    private static Task<MessagingMessage[]> Outbound(IsolatedMaterialDatabase isolated) =>
        isolated.Context.Set<MessagingMessage>().Where(row => row.Direction == "Outbound").ToArrayAsync();

    [PostgresFact]
    public async Task Approved_draft_is_queued_once_and_suppressed_when_the_material_changes()
    {
        await using var isolated = await IsolatedMaterialDatabase.Create();
        var (conversation, incoming) = await Arrange(isolated, "Tem estacionamento? Meu CPF é 123.456.789-09 <conversa>");
        var model = new Model(new(Reply, false), true); var (_, automation) = Build(isolated, model, new(Start));
        await automation.OnIncomingAsync(conversation.Id, incoming.Id, default);
        await automation.OnIncomingAsync(conversation.Id, incoming.Id, default);
        var reply = Assert.Single(await Outbound(isolated));
        Assert.Equal(Reply, reply.Text); Assert.Equal("AiReply", reply.ContextKind); Assert.Equal("Bot", conversation.Mode);
        Assert.DoesNotContain("123.456", model.Transcript); Assert.DoesNotContain("<", model.Transcript);
        Assert.True(await automation.PrepareOutgoingAsync(reply.Id, default));
        (await isolated.Context.Set<MessagingKnowledge>().SingleAsync()).Content = "Não há estacionamento.";
        await isolated.Context.SaveChangesAsync();
        Assert.False(await automation.PrepareOutgoingAsync(reply.Id, default)); Assert.Equal("Cancelled", reply.State);
    }

    [PostgresTheory]
    [InlineData("blocked-by-judge")]
    [InlineData("blocked-by-rules")]
    [InlineData("needs-human")]
    [InlineData("disabled")]
    [InlineData("no-material")]
    public async Task Anything_uncertain_goes_to_the_team_and_the_draft_is_never_sent(string scenario)
    {
        await using var isolated = await IsolatedMaterialDatabase.Create();
        var (conversation, incoming) = await Arrange(isolated, "Tem estacionamento?", scenario != "disabled", scenario != "no-material");
        var text = scenario == "blocked-by-rules" ? "Sua reserva está confirmada por R$ 10,00." : Reply;
        var (_, automation) = Build(isolated, new Model(new(text, scenario == "needs-human"), scenario != "blocked-by-judge"), new(Start));
        await automation.OnIncomingAsync(conversation.Id, incoming.Id, default);
        Assert.Equal("Team", conversation.Mode);
        var notice = Assert.Single(await Outbound(isolated));
        Assert.Equal("Handoff", notice.Purpose); Assert.NotEqual(text, notice.Text);
    }

    [PostgresFact]
    public async Task Turning_the_option_off_suppresses_a_reply_that_is_still_queued()
    {
        await using var isolated = await IsolatedMaterialDatabase.Create();
        var (conversation, incoming) = await Arrange(isolated, "Tem estacionamento?");
        var (service, automation) = Build(isolated, new Model(new(Reply, false), true), new(Start));
        await automation.OnIncomingAsync(conversation.Id, incoming.Id, default);
        var reply = Assert.Single(await Outbound(isolated));
        var current = await service.SettingsAsync(default);
        await service.SaveSettingsAsync(new(current.Version, true, false, false, "18:00", AiRepliesEnabled: false), default);
        Assert.False(await automation.PrepareOutgoingAsync(reply.Id, default)); Assert.Equal("Cancelled", reply.State);
    }

    [PostgresFact]
    public async Task Settings_keep_omitted_fields_and_reject_an_invalid_wait_limit()
    {
        await using var isolated = await IsolatedMaterialDatabase.Create();
        var service = new MessagingService(isolated.Context, new Clock(Start));
        var saved = await service.SaveSettingsAsync(new(0, true, false, false, "18:00", true, 30), default);
        var older = await service.SaveSettingsAsync(new(saved.Version, true, false, false, "18:00"), default);
        Assert.True(older.AiRepliesEnabled); Assert.Equal(30, older.ResponseAlertMinutes);
        foreach (var minutes in new[] { 0, 1441 })
            await Assert.ThrowsAsync<MessagingRuleException>(() => service.SaveSettingsAsync(new(older.Version, true, false, false, "18:00", true, minutes), default));
    }

    [PostgresFact]
    public async Task Audit_records_the_autonomy_switch_without_the_material_text()
    {
        await using var isolated = await IsolatedMaterialDatabase.Create();
        var options = new DbContextOptionsBuilder<LongBeachDbContext>().UseNpgsql(isolated.Connection)
            .AddInterceptors(new AuditSaveChangesInterceptor(new LongBeach.Application.Abstractions.NullAuditContext(), TimeProvider.System)).Options;
        await using var audited = new LongBeachDbContext(options, TimeProvider.System);
        var service = new MessagingService(audited, new Clock(Start));
        await service.SaveSettingsAsync(new(0, true, false, false, "18:00", true, 15), default);
        await service.SaveKnowledgeAsync(null, new("Título reservado", "Conteúdo reservado", true), default);
        var entries = string.Join('\n', await audited.AuditLogs.AsNoTracking().Select(row => row.MetadataJson).ToArrayAsync());
        Assert.Contains("AiRepliesEnabled", entries); Assert.DoesNotContain("reservado", entries);
    }

    [PostgresFact]
    public async Task Migration_adds_safe_defaults_to_existing_settings_and_refuses_to_drop_material()
    {
        const string previous = "20261202140000_SefazDistribution";
        await using var isolated = await IsolatedMaterialDatabase.Create();
        var migrator = isolated.Context.GetService<IMigrator>();
        await migrator.MigrateAsync(previous);
        await isolated.Context.Database.ExecuteSqlRawAsync("""
            INSERT INTO messaging_settings ("Id","BotEnabled","ClassRemindersEnabled","RentalRemindersEnabled","ReminderTime","Version","CreatedAtUtc")
            VALUES ('00000000-0000-0000-0000-000000000031', true, false, false, '18:00', 1, now())
            """);
        await migrator.MigrateAsync();
        var settings = await new MessagingService(isolated.Context, new Clock(Start)).SettingsAsync(default);
        Assert.False(settings.AiRepliesEnabled); Assert.Equal(15, settings.ResponseAlertMinutes);
        isolated.Context.Add(new MessagingKnowledge { Title = "Material", Content = "Texto", Approved = false });
        await isolated.Context.SaveChangesAsync();
        await Assert.ThrowsAsync<PostgresException>(() => migrator.MigrateAsync(previous));
    }

    [PostgresFact]
    public async Task Migration_recovers_conversations_that_were_already_waiting()
    {
        await using var isolated = await IsolatedMaterialDatabase.Create();
        var migrator = isolated.Context.GetService<IMigrator>();
        MessagingConversation Conversation(int number) => new($"551199999000{number}@s.whatsapp.net", $"551199999000{number}", "Contato fictício");
        MessagingMessage Message(MessagingConversation conversation, int minute, string direction, string state = "Received", string purpose = "Manual", bool history = false) =>
            new(conversation.Id, direction, direction == "Inbound" ? "Customer" : "Staff", "Texto fictício", Start.AddMinutes(minute), state, $"synthetic-{minute}")
            { Purpose = purpose, IsHistory = history };
        var waiting = Conversation(1); var answered = Conversation(2); var completed = Conversation(3); var imported = Conversation(4);
        completed.Act("complete", Guid.NewGuid());
        isolated.Context.AddRange(waiting, answered, completed, imported,
            Message(waiting, 0, "Inbound"), Message(waiting, 1, "Outbound", "Sent"),
            Message(waiting, 2, "Inbound"), Message(waiting, 3, "Inbound"),
            Message(waiting, 4, "Outbound", "Sent", "Handoff"), Message(waiting, 5, "Outbound", "Failed"),
            Message(answered, 0, "Inbound"), Message(answered, 1, "Outbound", "Read"),
            Message(completed, 0, "Inbound"),
            Message(imported, 0, "Inbound", history: true));
        await isolated.Context.SaveChangesAsync();
        await migrator.MigrateAsync("20261202140000_SefazDistribution");
        await migrator.MigrateAsync();
        var rows = await isolated.Context.Set<MessagingConversation>().AsNoTracking().ToDictionaryAsync(row => row.Id);
        Assert.Equal(Start.AddMinutes(2), rows[waiting.Id].WaitingSinceUtc);
        Assert.Equal(Start.AddMinutes(3), rows[waiting.Id].LastInboundAtUtc);
        Assert.Null(rows[answered.Id].WaitingSinceUtc); Assert.Equal(Start, rows[answered.Id].LastInboundAtUtc);
        Assert.Null(rows[completed.Id].WaitingSinceUtc); Assert.Equal(Start, rows[completed.Id].LastInboundAtUtc);
        Assert.Null(rows[imported.Id].WaitingSinceUtc); Assert.Null(rows[imported.Id].LastInboundAtUtc);
    }

    [PostgresFact]
    public async Task Asking_for_a_person_never_calls_the_model()
    {
        await using var isolated = await IsolatedMaterialDatabase.Create();
        var (conversation, incoming) = await Arrange(isolated, "quero falar com um atendente");
        var model = new Model(new(Reply, false), true); var (_, automation) = Build(isolated, model, new(Start));
        await automation.OnIncomingAsync(conversation.Id, incoming.Id, default);
        Assert.Equal(0, model.Drafts); Assert.Equal("Team", conversation.Mode);
        Assert.Equal(MessagingHandoff.Confirmation, Assert.Single(await Outbound(isolated)).Text);
    }

    [PostgresFact]
    public async Task Unanswered_conversation_is_listed_after_the_limit_until_a_reply_is_sent()
    {
        await using var isolated = await IsolatedMaterialDatabase.Create();
        var (conversation, _) = await Arrange(isolated, "Alguém pode me ajudar?");
        var clock = new Clock(Start.AddMinutes(14)); var (service, _) = Build(isolated, new Model(null, false), clock);
        Assert.Empty((await service.ConversationsAsync(null, null, null, 1, 20, default, true)).Items);
        clock.Now = Start.AddMinutes(16);
        Assert.True(Assert.Single((await service.ConversationsAsync(null, null, null, 1, 20, default, true)).Items).ResponseOverdue);
        // The handoff notice is not an answer; a message sent from the arena phone is.
        await service.IngestAsync(new("event-phone", "message", conversation.ExternalId, "synthetic-phone", FromMe: true,
            OccurredAtUtc: clock.Now, Text: "Oi, já estou vendo."), default);
        Assert.Null(conversation.WaitingSinceUtc);
        Assert.Empty((await service.ConversationsAsync(null, null, null, 1, 20, default, true)).Items);
    }
}
