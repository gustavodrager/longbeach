using System.Data;
using LongBeach.Domain.Bar;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;

namespace LongBeach.Infrastructure.Bar;

public sealed partial class BarCatalogService
{
    public async Task DeleteProduct(Guid id, int version, CancellationToken ct)
    {
        if (version <= 0) throw new BarRuleException("Atualize o produto antes de excluir.", 409);
        await using var transaction = db.Database.CurrentTransaction is null
            ? await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct) : null;
        if (db.Database.CurrentTransaction!.GetDbTransaction().IsolationLevel != IsolationLevel.Serializable)
            throw new InvalidOperationException("A exclusão do produto exige uma transação serializável.");
        var product = await db.Set<BarProduct>().FromSqlInterpolated($"SELECT * FROM bar_products WHERE \"Id\" = {id} FOR UPDATE")
            .SingleOrDefaultAsync(ct) ?? throw new BarRuleException("Produto não encontrado.", 404);
        var entry = db.Entry(product);
        if (entry.State != EntityState.Unchanged)
            throw new BarRuleException("Conclua ou descarte a edição pendente do produto antes de excluir.", 409);
        await entry.ReloadAsync(ct);
        // A repeat of a completed deletion does not alter its version or history.
        if (!product.Active) return;
        if (product.Version != version) throw new BarRuleException("Produto alterado por outro usuário. Recarregue o cadastro.", 409);
        product.Archive();
        await db.SaveChangesAsync(ct);
        if (transaction is not null) await transaction.CommitAsync(ct);
    }
}
