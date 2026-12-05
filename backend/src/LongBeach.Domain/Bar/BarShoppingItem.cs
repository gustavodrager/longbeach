using LongBeach.Domain.Common;

namespace LongBeach.Domain.Bar;

/// <summary>Something the Bar team needs bought or done. A reminder only: it moves no stock or money.</summary>
public sealed class BarShoppingItem : Entity
{
    private BarShoppingItem() { }
    public BarShoppingItem(Guid id, string kind, string description, string? details, bool urgent, Guid actor) : base(id)
    {
        if (id == Guid.Empty || actor == Guid.Empty) throw new BarRuleException("Identificação do pedido e responsável obrigatórios.");
        if (kind is not ("Purchase" or "Service")) throw new BarRuleException("Informe se é compra ou serviço.");
        Kind = kind;
        Description = BarRules.Text(description, 160, "O que precisa");
        Details = string.IsNullOrWhiteSpace(details) ? null : BarRules.Text(details, 500, "Detalhes");
        Urgent = urgent; ActorId = actor;
    }
    public string Kind { get; private set; } = "Purchase";
    public string Description { get; private set; } = "";
    public string? Details { get; private set; }
    public bool Urgent { get; private set; }
    public Guid ActorId { get; private set; }
    public string State { get; private set; } = "Open";
    public Guid? ResolvedById { get; private set; }
    public DateTimeOffset? ResolvedAtUtc { get; private set; }
    public int Version { get; private set; }

    // Repeating the same action is harmless, so a lost response can simply be retried.
    public void Complete(Guid actor, DateTimeOffset now) => Resolve("Done", actor, now);
    public void Remove(Guid actor, DateTimeOffset now) => Resolve("Removed", actor, now);
    public void Reopen()
    {
        if (State == "Open") return;
        if (State != "Done") throw new BarRuleException("Este pedido foi removido. Registre um novo se ainda for necessário.", 409);
        State = "Open"; ResolvedById = null; ResolvedAtUtc = null; Version++;
    }
    private void Resolve(string state, Guid actor, DateTimeOffset now)
    {
        if (State == state) return;
        if (State != "Open") throw new BarRuleException("Este pedido já mudou de situação. Atualize a lista.", 409);
        if (actor == Guid.Empty) throw new BarRuleException("Responsável obrigatório.");
        State = state; ResolvedById = actor; ResolvedAtUtc = now; Version++;
    }
}
