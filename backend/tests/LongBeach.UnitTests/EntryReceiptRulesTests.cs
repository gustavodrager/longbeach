using System.Text.Json.Nodes;
using LongBeach.Application.Finance;
using LongBeach.Contracts.Finance;

namespace LongBeach.UnitTests;

public sealed class EntryReceiptRulesTests
{
    private static readonly DateOnly Today = new(2026, 12, 9);
    private static EntryReceiptInput Input(decimal amount = 100m, string method = "Pix", string date = "2026-12-09", int version = 1, Guid? operation = null, string? notes = null) =>
        new(operation ?? Guid.NewGuid(), amount, DateOnly.Parse(date), version, method, notes);
    private static JsonObject Entry(string direction = "Receber", string status = "Pendente", decimal amount = 100m) =>
        new() { ["id"] = Guid.NewGuid().ToString(), ["name"] = "Mensalidade", ["direction"] = direction, ["amount"] = amount, ["status"] = status, ["paidDate"] = "", ["dueDate"] = "2026-12-10", ["version"] = 1 };

    [Fact]
    public void Normalize_canonicalizes_the_method_and_trims_notes()
    {
        var normalized = EntryReceiptRules.Normalize(Input(method: " pix ", notes: "  conferido  "), Today);
        Assert.Equal("Pix", normalized.Method);
        Assert.Equal("conferido", normalized.Notes);
        Assert.Null(EntryReceiptRules.Normalize(Input(notes: "   "), Today).Notes);
    }

    [Theory]
    [InlineData(0, "Pix", "2026-12-09")]
    [InlineData(-5, "Pix", "2026-12-09")]
    [InlineData(100.001, "Pix", "2026-12-09")]
    [InlineData(1_000_000_000, "Pix", "2026-12-09")]
    [InlineData(100, "Cheque", "2026-12-09")]
    [InlineData(100, "", "2026-12-09")]
    [InlineData(100, "Pix", "2026-12-10")]
    public void Normalize_rejects_invalid_receipts(double amount, string method, string date) =>
        Assert.Throws<EntryReceiptRuleException>(() => EntryReceiptRules.Normalize(Input((decimal)amount, method, date), Today));

    [Fact]
    public void Normalize_rejects_an_empty_operation_key_a_negative_version_and_long_notes()
    {
        Assert.Throws<EntryReceiptRuleException>(() => EntryReceiptRules.Normalize(Input(operation: Guid.Empty), Today));
        Assert.Throws<EntryReceiptRuleException>(() => EntryReceiptRules.Normalize(Input(version: -1), Today));
        Assert.Throws<EntryReceiptRuleException>(() => EntryReceiptRules.Normalize(Input(notes: new string('x', 301)), Today));
    }

    [Fact]
    public void Reversal_requires_a_reason_and_a_valid_key()
    {
        Assert.Equal("Valor errado", EntryReceiptRules.Normalize(new EntryReceiptReversalInput(Guid.NewGuid(), 2, "  Valor errado ")).Reason);
        Assert.Throws<EntryReceiptRuleException>(() => EntryReceiptRules.Normalize(new EntryReceiptReversalInput(Guid.NewGuid(), 2, "  ")));
        Assert.Throws<EntryReceiptRuleException>(() => EntryReceiptRules.Normalize(new EntryReceiptReversalInput(Guid.Empty, 2, "motivo")));
        Assert.Throws<EntryReceiptRuleException>(() => EntryReceiptRules.Normalize(new EntryReceiptReversalInput(Guid.NewGuid(), 2, new string('x', 501))));
    }

    [Fact]
    public void Only_a_pending_receivable_with_the_full_amount_can_be_received() => EntryReceiptRules.EnsureCanReceive(Entry(), 100m);

    [Fact]
    public void Payables_and_partial_amounts_are_refused()
    {
        Assert.Throws<EntryReceiptRuleException>(() => EntryReceiptRules.EnsureCanReceive(Entry(direction: "Pagar"), 100m));
        Assert.Throws<EntryReceiptRuleException>(() => EntryReceiptRules.EnsureCanReceive(Entry(), 99.99m));
        Assert.Throws<EntryReceiptRuleException>(() => EntryReceiptRules.EnsureCanReceive(Entry(), 100.01m));
    }

    [Theory]
    [InlineData("Pago")]
    [InlineData("Cancelado")]
    public void Entries_that_are_not_pending_are_a_conflict(string status)
    {
        var error = Assert.Throws<EntryReceiptRuleException>(() => EntryReceiptRules.EnsureCanReceive(Entry(status: status), 100m));
        Assert.True(error.Conflict);
    }

    [Fact]
    public void An_entry_that_already_carries_a_receipt_is_a_conflict()
    {
        var entry = Entry(); entry[EntryReceiptRules.MarkerField] = new JsonObject { ["id"] = Guid.NewGuid().ToString() };
        Assert.True(Assert.Throws<EntryReceiptRuleException>(() => EntryReceiptRules.EnsureCanReceive(entry, 100m)).Conflict);
    }

    [Fact]
    public void Managed_expenses_are_not_receivables()
    {
        var entry = Entry(); entry["expense"] = new JsonObject { ["version"] = 1 };
        Assert.Throws<EntryReceiptRuleException>(() => EntryReceiptRules.EnsureCanReceive(entry, 100m));
    }

    [Fact]
    public void Write_without_a_saved_receipt_drops_a_forged_marker()
    {
        var incoming = Entry(); incoming[EntryReceiptRules.MarkerField] = new JsonObject { ["id"] = Guid.NewGuid().ToString() };
        Assert.Null(EntryReceiptRules.PrepareWrite(incoming, Entry().ToJsonString()));
        Assert.False(incoming.ContainsKey(EntryReceiptRules.MarkerField));
        var created = Entry(); created[EntryReceiptRules.MarkerField] = new JsonObject();
        Assert.Null(EntryReceiptRules.PrepareWrite(created, null));
        Assert.False(created.ContainsKey(EntryReceiptRules.MarkerField));
    }

    [Fact]
    public void Write_after_a_receipt_keeps_the_marker_and_allows_harmless_edits()
    {
        var saved = Entry(status: "Pago"); saved["paidDate"] = "2026-12-09"; saved[EntryReceiptRules.MarkerField] = new JsonObject { ["id"] = "r1", ["method"] = "Pix" };
        var incoming = JsonNode.Parse(saved.ToJsonString())!.AsObject();
        incoming["name"] = "Mensalidade conferida"; incoming[EntryReceiptRules.MarkerField] = new JsonObject { ["id"] = "forjado" };
        Assert.Null(EntryReceiptRules.PrepareWrite(incoming, saved.ToJsonString()));
        Assert.Equal("r1", incoming[EntryReceiptRules.MarkerField]!["id"]!.ToString());
    }

    [Theory]
    [InlineData("amount", 120)]
    [InlineData("status", "Pendente")]
    [InlineData("paidDate", "2026-12-01")]
    [InlineData("direction", "Pagar")]
    public void Write_after_a_receipt_refuses_to_change_money_state_or_date(string field, object value)
    {
        var saved = Entry(status: "Pago"); saved["paidDate"] = "2026-12-09"; saved[EntryReceiptRules.MarkerField] = new JsonObject { ["id"] = "r1" };
        var incoming = JsonNode.Parse(saved.ToJsonString())!.AsObject();
        incoming[field] = JsonValue.Create(value);
        Assert.NotNull(EntryReceiptRules.PrepareWrite(incoming, saved.ToJsonString()));
    }

    [Fact]
    public void Amount_comparison_is_numeric_not_textual()
    {
        var saved = Entry(status: "Pago", amount: 100m); saved["paidDate"] = "2026-12-09"; saved[EntryReceiptRules.MarkerField] = new JsonObject { ["id"] = "r1" };
        var incoming = JsonNode.Parse(saved.ToJsonString())!.AsObject();
        incoming["amount"] = JsonNode.Parse("100.00");
        Assert.Null(EntryReceiptRules.PrepareWrite(incoming, saved.ToJsonString()));
    }
}
