using System.Text.Json;
using System.Text.Json.Nodes;
using LongBeach.Contracts.Finance;

namespace LongBeach.Application.Finance;

public sealed class EntryReceiptRuleException(string message, bool conflict = false) : Exception(message)
{
    public bool Conflict { get; } = conflict;
}

/// <summary>
/// Regras do recebimento manual de um lançamento Receber. O lançamento continua sendo a fonte de verdade
/// da cobrança; cada recebimento ou estorno fica num diário imutável (<see cref="Kind"/>).
/// </summary>
public static class EntryReceiptRules
{
    public const string Kind = "entryReceipts";
    public const string MarkerField = "receipt";
    public const string ReceiptType = "Receipt";
    public const string ReversalType = "Reversal";
    public static readonly string[] Methods = ["Dinheiro", "Pix", "Cartão de débito", "Cartão de crédito", "Transferência", "Outro"];
    public static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public static EntryReceiptInput Normalize(EntryReceiptInput input, DateOnly today)
    {
        if (input.OperationId == Guid.Empty || input.Version < 0) throw new EntryReceiptRuleException("Confira a chave da operação e a versão do lançamento.");
        if (input.Amount <= 0 || input.Amount > 999_999_999m || decimal.Round(input.Amount, 2) != input.Amount)
            throw new EntryReceiptRuleException("Informe um valor maior que zero, com até duas casas decimais.");
        if (input.ReceivedDate == default || input.ReceivedDate > today) throw new EntryReceiptRuleException("Informe a data do recebimento, até hoje.");
        var method = Methods.FirstOrDefault(x => string.Equals(x, input.Method?.Trim(), StringComparison.OrdinalIgnoreCase))
            ?? throw new EntryReceiptRuleException("Escolha a forma de recebimento: " + string.Join(", ", Methods) + ".");
        var notes = input.Notes?.Trim();
        if (notes is { Length: > 300 }) throw new EntryReceiptRuleException("As observações aceitam até 300 caracteres.");
        return input with { Method = method, Notes = string.IsNullOrEmpty(notes) ? null : notes };
    }

    public static EntryReceiptReversalInput Normalize(EntryReceiptReversalInput input)
    {
        if (input.OperationId == Guid.Empty || input.Version < 0) throw new EntryReceiptRuleException("Confira a chave da operação e a versão do lançamento.");
        var reason = input.Reason?.Trim() ?? "";
        if (reason.Length == 0 || reason.Length > 500) throw new EntryReceiptRuleException("Informe o motivo do estorno (até 500 caracteres).");
        return input with { Reason = reason };
    }

    public static string Text(JsonObject body, string key) => body[key]?.ToString() ?? "";

    public static bool HasReceipt(JsonObject body) => body[MarkerField] is JsonObject;

    /// <summary>Lançamento a receber, pendente, que ainda pode ser recebido: o mesmo critério de <see cref="EnsureCanReceive"/>, sem lançar exceção.</summary>
    public static bool IsOpen(JsonObject body)
    {
        if (Text(body, "direction") != "Receber" || Text(body, "status") != "Pendente" || HasReceipt(body)) return false;
        var element = JsonSerializer.SerializeToElement(body);
        return !ExpenseRules.Reserved(element) && !ExpenseRules.Managed(element);
    }

    /// <summary>Só recebível pendente, a receber, que não seja despesa controlada em outra área, aceita recebimento.</summary>
    public static void EnsureCanReceive(JsonObject body, decimal amount)
    {
        if (Text(body, "direction") != "Receber") throw new EntryReceiptRuleException("Só lançamentos a receber aceitam recebimento.");
        if (ExpenseRules.Reserved(JsonSerializer.SerializeToElement(body)) || ExpenseRules.Managed(JsonSerializer.SerializeToElement(body)))
            throw new EntryReceiptRuleException("Este lançamento é controlado em Despesas e pagamentos.");
        if (HasReceipt(body) || Text(body, "status") != "Pendente")
            throw new EntryReceiptRuleException("O lançamento já foi recebido ou cancelado. Atualize os dados.", true);
        var entryAmount = body["amount"]?.GetValue<decimal>() ?? 0m;
        if (entryAmount != amount) throw new EntryReceiptRuleException("O recebimento deve ser igual ao valor do lançamento (" + entryAmount.ToString("0.00", System.Globalization.CultureInfo.GetCultureInfo("pt-BR")) + "). Pagamento parcial ainda não é aceito.");
    }

    /// <summary>
    /// Guarda do PUT genérico. Depois de um recebimento, valor, estado e data não mudam por edição comum:
    /// o caminho é estornar. O marcador do recebimento é do sistema e nunca vem do cliente.
    /// </summary>
    public static string? PrepareWrite(JsonObject incoming, string? savedPayload)
    {
        var saved = savedPayload is null ? null : JsonNode.Parse(savedPayload)!.AsObject();
        if (saved is null || !HasReceipt(saved))
        {
            incoming.Remove(MarkerField);
            return null;
        }
        var changed = Amount(incoming) != Amount(saved) || new[] { "status", "paidDate", "direction" }.Any(key => Text(incoming, key) != Text(saved, key));
        if (changed) return "Este lançamento tem um recebimento registrado. Estorne o recebimento para corrigir valor, situação ou data.";
        incoming[MarkerField] = saved[MarkerField]!.DeepClone();
        return null;
    }

    private static decimal? Amount(JsonObject body) => body["amount"] is JsonValue value && value.TryGetValue<decimal>(out var amount) ? amount : null;
}
