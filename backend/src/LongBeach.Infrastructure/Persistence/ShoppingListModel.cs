using LongBeach.Domain.Bar;
using LongBeach.Domain.Identity;
using Microsoft.EntityFrameworkCore;

namespace LongBeach.Infrastructure.Persistence;

public static class ShoppingListModel
{
    public static void Configure(ModelBuilder model)
    {
        var items = model.Entity<BarShoppingItem>();
        items.ToTable("bar_shopping_items", t => t.HasCheckConstraint("CK_bar_shopping_item", "\"Kind\" IN ('Purchase','Service') AND \"State\" IN ('Open','Done','Removed')"));
        items.HasKey(x => x.Id); items.Property(x => x.Id).ValueGeneratedNever();
        items.Property(x => x.Kind).HasMaxLength(16).IsRequired();
        items.Property(x => x.Description).HasMaxLength(160).IsRequired();
        items.Property(x => x.Details).HasMaxLength(500);
        items.Property(x => x.State).HasMaxLength(16).IsRequired();
        items.Property(x => x.Version).IsConcurrencyToken();
        items.HasIndex(x => new { x.State, x.ResolvedAtUtc });
        items.HasOne<User>().WithMany().HasForeignKey(x => x.ActorId).OnDelete(DeleteBehavior.Restrict);
        items.HasOne<User>().WithMany().HasForeignKey(x => x.ResolvedById).OnDelete(DeleteBehavior.Restrict);
    }
}
