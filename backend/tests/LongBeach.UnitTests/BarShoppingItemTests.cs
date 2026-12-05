using LongBeach.Domain.Bar;

namespace LongBeach.UnitTests;

public sealed class BarShoppingItemTests
{
    private static readonly Guid Actor = Guid.NewGuid();
    private static BarShoppingItem Item() => new(Guid.NewGuid(), "Purchase", "  Gelo  ", "  ", true, Actor);

    [Fact]
    public void Keeps_only_the_written_text()
    {
        var item = Item();
        Assert.Equal("Gelo", item.Description);
        Assert.Null(item.Details);
        Assert.Equal("Open", item.State);
    }

    [Theory]
    [InlineData("Other", "Gelo")]
    [InlineData("Service", " ")]
    public void Rejects_unknown_kind_or_empty_description(string kind, string description) =>
        Assert.Throws<BarRuleException>(() => new BarShoppingItem(Guid.NewGuid(), kind, description, null, false, Actor));

    [Fact]
    public void Completing_is_repeatable_and_can_be_undone()
    {
        var item = Item(); var first = DateTimeOffset.UtcNow;
        item.Complete(Actor, first);
        item.Complete(Guid.NewGuid(), first.AddHours(1));
        Assert.Equal((Actor, first, 1), (item.ResolvedById!.Value, item.ResolvedAtUtc!.Value, item.Version));
        Assert.Equal(409, Assert.Throws<BarRuleException>(() => item.Remove(Actor, first)).StatusCode);
        item.Reopen();
        Assert.Equal("Open", item.State);
        Assert.Null(item.ResolvedById);
        item.Remove(Actor, first);
        Assert.Throws<BarRuleException>(item.Reopen);
    }
}
