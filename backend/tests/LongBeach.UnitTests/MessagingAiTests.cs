using System.Net;
using System.Text;
using System.Text.Json;
using LongBeach.Application.Messaging;
using LongBeach.Domain.Messaging;
using LongBeach.Infrastructure.Messaging;
using Microsoft.Extensions.Configuration;

namespace LongBeach.UnitTests;

public sealed class MessagingAiTests
{
    // Synthetic Messages API: records the request and answers with the given structured text.
    private sealed class ModelHandler(string answer, string stopReason = "end_turn", HttpStatusCode status = HttpStatusCode.OK) : HttpMessageHandler
    {
        public JsonElement Sent { get; private set; }
        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            using var payload = JsonDocument.Parse(await request.Content!.ReadAsStringAsync(cancellationToken));
            Sent = payload.RootElement.Clone();
            return new(status)
            {
                Content = new StringContent(JsonSerializer.Serialize(new
                {
                    id = "msg_synthetic", type = "message", role = "assistant", model = "claude-opus-5-5",
                    content = new[] { new { type = "text", text = answer } }, stop_reason = stopReason,
                    usage = new { input_tokens = 1, output_tokens = 1 }
                }), Encoding.UTF8, "application/json")
            };
        }
    }
    private static MessagingAi Service(HttpClient client) => new(client, new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        { ["Messaging:Ai:Enabled"] = "true", ["Messaging:Ai:ApiKey"] = "synthetic-model-only-not-a-real-key" }).Build());
    private static readonly MessagingSource[] Sources = [new(Guid.NewGuid(), "Estacionamento", "Gratuito para clientes.")];
    private const string Human = "{\"action\":\"human\",\"faqId\":null,\"activityKey\":null,\"confirmation\":null}";
    private static string UserText(JsonElement sent)
    {
        var content = sent.GetProperty("messages")[0].GetProperty("content");
        return content.ValueKind == JsonValueKind.String ? content.GetString()! : content[0].GetProperty("text").GetString()!;
    }

    [Fact]
    public async Task Model_receives_the_entire_message_including_a_final_change_of_intent()
    {
        using var handler = new ModelHandler(Human); using var client = new HttpClient(handler);
        var text = new string('a', 5000) + "\nCorreção: não vou à aula amanhã e não quero mais lembretes.";
        var decision = await Service(client).DecideAsync(text, [], [], default);
        Assert.Equal(text, UserText(handler.Sent)); Assert.Equal("human", decision.Action);
        Assert.Equal("claude-opus-5-5", handler.Sent.GetProperty("model").GetString());
        Assert.Equal("low", handler.Sent.GetProperty("output_config").GetProperty("effort").GetString());
        Assert.Equal("json_schema", handler.Sent.GetProperty("output_config").GetProperty("format").GetProperty("type").GetString());
        Assert.Equal("default", handler.Sent.GetProperty("fallbacks").GetString());
        Assert.False(handler.Sent.TryGetProperty("tool_choice", out _));
    }

    [Fact]
    public async Task Draft_is_read_from_structured_output()
    {
        using var handler = new ModelHandler("{\"text\":\"Temos estacionamento.\",\"needsHuman\":false}"); using var client = new HttpClient(handler);
        Assert.Equal(new MessagingDraft("Temos estacionamento.", false), await Service(client).DraftAsync("Cliente: tem vaga?", Sources, true, default));
    }

    [Theory]
    [InlineData("{\"block\":false}", "end_turn", HttpStatusCode.OK, true)]
    [InlineData("{\"block\":true}", "end_turn", HttpStatusCode.OK, false)]
    [InlineData("{\"block\":false}", "refusal", HttpStatusCode.OK, false)]
    [InlineData("{\"block\":false}", "max_tokens", HttpStatusCode.OK, false)]
    [InlineData("not-json", "end_turn", HttpStatusCode.OK, false)]
    [InlineData("{\"block\":false}", "end_turn", HttpStatusCode.InternalServerError, false)]
    public async Task Judge_approves_only_an_explicit_complete_answer(string answer, string stop, HttpStatusCode status, bool expected)
    {
        using var handler = new ModelHandler(answer, stop, status); using var client = new HttpClient(handler);
        Assert.Equal(expected, await Service(client).ApproveAsync("Temos estacionamento.", Sources, default));
        Assert.Equal("claude-haiku-5-5", handler.Sent.GetProperty("model").GetString());
        Assert.DoesNotContain("<conversa>", UserText(handler.Sent));
    }

    [Theory]
    [InlineData("atendente", true)]
    [InlineData("Quero falar com uma pessoa de verdade", true)]
    [InlineData("tem alguém aí?", true)]
    [InlineData("não quero falar com robô", true)]
    [InlineData("não preciso de atendente, só o horário", false)]
    [InlineData("o atendente de ontem foi ótimo", false)]
    [InlineData("tem alguém na lista?", false)]
    public void Detects_a_request_for_a_person(string text, bool expected) => Assert.Equal(expected, MessagingHandoff.Requested(text));

    [Theory]
    [InlineData("A diária custa R$ 80,00.", null)]
    [InlineData("A diária custa 80 reais.", null)]
    [InlineData("A diária custa R$ 70.", "valor")]
    [InlineData("Hoje tem 20% de desconto.", "promocao")]
    [InlineData("Sua reserva está confirmada!", "confirmacao")]
    [InlineData("Faça o pix para a chave 11999990000.", "pagamento")]
    [InlineData("Veja em https://exemplo.test/promo", "link")]
    public void Reply_rules_block_what_the_approved_material_does_not_support(string reply, string? reason) =>
        Assert.Equal(reason, MessagingReplyGuard.Reason(reply, ["A diária custa R$ 80."]));
}
