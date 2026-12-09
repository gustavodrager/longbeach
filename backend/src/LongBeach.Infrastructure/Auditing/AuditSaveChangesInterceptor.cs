using System.Text.Json;
using LongBeach.Application.Abstractions;
using LongBeach.Application.Operations;
using LongBeach.Domain.Auditing;
using LongBeach.Domain.Operations;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.EntityFrameworkCore.Metadata;

namespace LongBeach.Infrastructure.Auditing;

public sealed class AuditSaveChangesInterceptor(
    IAuditContext auditContext,
    TimeProvider timeProvider) : SaveChangesInterceptor
{
    private static readonly string[] SensitiveFragments =
        ["password", "token", "secret", "key"];

    public override InterceptionResult<int> SavingChanges(
        DbContextEventData eventData,
        InterceptionResult<int> result)
    {
        AppendAuditEntries(eventData.Context);
        return base.SavingChanges(eventData, result);
    }

    public override ValueTask<InterceptionResult<int>> SavingChangesAsync(
        DbContextEventData eventData,
        InterceptionResult<int> result,
        CancellationToken cancellationToken = default)
    {
        AppendAuditEntries(eventData.Context);
        return base.SavingChangesAsync(eventData, result, cancellationToken);
    }

    private void AppendAuditEntries(DbContext? dbContext)
    {
        if (dbContext is null)
        {
            return;
        }

        dbContext.ChangeTracker.DetectChanges();
        var now = timeProvider.GetUtcNow();
        var candidates = dbContext.ChangeTracker
            .Entries()
            .Where(entry => entry.Entity is not AuditLog &&
                            entry.State is EntityState.Added or EntityState.Modified or EntityState.Deleted)
            .ToArray();

        if (candidates.Length == 0)
        {
            return;
        }

        var audits = candidates.Select(entry => AuditLog.Create(
            auditContext.UserId,
            IsClassDeletion(entry) ? "ClassSoftDeleted" : entry.State.ToString(),
            entry.Metadata.ClrType.Name,
            GetPrimaryKey(entry),
            JsonSerializer.Serialize(BuildChanges(entry)),
            auditContext.IpAddress,
            auditContext.UserAgent,
            auditContext.CorrelationId,
            now));

        dbContext.Set<AuditLog>().AddRange(audits);
    }

    private static string? GetPrimaryKey(EntityEntry entry)
    {
        var values = entry.Properties
            .Where(property => property.Metadata.IsPrimaryKey())
            .Select(property => property.CurrentValue?.ToString())
            .Where(value => !string.IsNullOrWhiteSpace(value));

        var key = string.Join(':', values);
        return string.IsNullOrWhiteSpace(key) ? null : key;
    }

    private static object BuildChanges(EntityEntry entry)
    {
        if (IsClassDeletion(entry) && entry.Entity is OperationalRecord deletedClass)
        {
            var payload = JsonSerializer.Deserialize<JsonElement>(deletedClass.Payload);
            var changed = entry.Context.ChangeTracker.Entries<OperationalRecord>()
                .Where(row => row.State == EntityState.Modified && row.Entity.Id != deletedClass.Id)
                .Select(row => (row.Entity.Kind, Payload: JsonSerializer.Deserialize<JsonElement>(row.Entity.Payload)))
                .Where(row => ClassDeletionRules.References(row.Payload, deletedClass.Id)).ToArray();
            return new { deletedClass.Kind,
                DeletedAt = OperationalValidation.Text(payload, "deletedAt"),
                DeletedBy = OperationalValidation.Text(payload, "deletedBy"),
                ClosedEnrollments = changed.Count(row => row.Kind == "enrollments" && ClassDeletionRules.Flag(row.Payload, "closedByClassDeletion")),
                CancelledReservations = changed.Count(row => row.Kind == "reservations" && ClassDeletionRules.Flag(row.Payload, "cancelledByClassDeletion")),
                Data = "[OMITTED: may contain personal data]" };
        }
        if (entry.Entity.GetType().Namespace == "LongBeach.Domain.Messaging")
            return entry.Properties.Where(property => property.Metadata.IsPrimaryKey() || property.Metadata.Name is
                "ConversationId" or "OperationId" or "AuthorUserId" or "UploadedBy" or "ResourceId" or "Version" or "State" or "Status" or "Mode" or "Approved" or "AutomationProcessed"
                or "BotEnabled" or "AiRepliesEnabled" or "ClassRemindersEnabled" or "RentalRemindersEnabled" or "ResponseAlertMinutes" or "ContextKind")
                .ToDictionary(property => property.Metadata.Name, property => (object?)new { Before = entry.State == EntityState.Added ? null : property.OriginalValue, After = property.CurrentValue });
        if (entry.Entity is LongBeach.Domain.Customers.Customer or LongBeach.Domain.Customers.CustomerSourceLink
            or LongBeach.Domain.Customers.CustomerSourceChange or LongBeach.Domain.Customers.CustomerOperation or LongBeach.Domain.Customers.CustomerMerge)
            return entry.Properties.Where(property => property.Metadata.IsPrimaryKey() || property.Metadata.Name is
                "UserId" or "MergedIntoId" or "Version" or "Status" or "Incomplete" or "Origin" or "Kind" or "SourceId" or "ParentId"
                or "LinkId" or "BeforeCustomerId" or "AfterCustomerId" or "CustomerId" or "TargetId" or "Undone" or "TransferredUserId")
                .ToDictionary(property => property.Metadata.Name, property => (object?)new
                {
                    Before = entry.State == EntityState.Added ? null : property.OriginalValue,
                    After = property.CurrentValue
                });
        if (entry.Entity is LongBeach.Domain.Finance.ExpenseAttachment attachment)
            return new { attachment.Id, attachment.ExpenseId, attachment.OperationId, attachment.ContentHash,
                attachment.UploadedBy, Data = "[OMITTED: expense attachment]" };
        if (entry.Entity is LongBeach.Domain.Fiscal.ReceivedInvoice invoice)
            return new { invoice.Id, invoice.ContentHash, invoice.ImportedBy, invoice.PurchaseId,
                PurposeBefore = entry.State == EntityState.Added ? null : entry.Property(nameof(invoice.Purpose)).OriginalValue,
                invoice.Purpose, invoice.ReviewVersion, Data = "[OMITTED: fiscal document]" };
        if (entry.Entity is OperationalRecord record)
        {
            if (record.Kind == "financeEntries")
                return new { record.Kind, Classification = new
                {
                    Before = entry.State == EntityState.Added ? null : Classification(entry.Property(nameof(OperationalRecord.Payload)).OriginalValue as string),
                    After = Classification(record.Payload)
                }, Values = new
                {
                    Before = entry.State == EntityState.Added ? null : FinancialValues(entry.Property(nameof(OperationalRecord.Payload)).OriginalValue as string),
                    After = FinancialValues(record.Payload)
                }, Data = "[OMITTED: may contain personal data]" };
            return new { record.Kind, Data = "[OMITTED: may contain personal data]" };
        }
        if (entry.State == EntityState.Modified)
        {
            return entry.Properties
                .Where(property => property.IsModified)
                .ToDictionary(
                    property => property.Metadata.Name,
                    property => (object)new
                    {
                        Before = SafeValue(property.Metadata.Name, property.OriginalValue),
                        After = SafeValue(property.Metadata.Name, property.CurrentValue)
                    });
        }

        var useOriginal = entry.State == EntityState.Deleted;
        return entry.Properties.ToDictionary(
            property => property.Metadata.Name,
            property => SafeValue(
                property.Metadata.Name,
                useOriginal ? property.OriginalValue : property.CurrentValue));
    }

    private static bool IsClassDeletion(EntityEntry entry) => entry.State == EntityState.Modified
        && entry.Entity is OperationalRecord { Kind: "classes" } record
        && ClassDeletionRules.IsDeleted(JsonSerializer.Deserialize<JsonElement>(record.Payload))
        && entry.Property(nameof(OperationalRecord.Payload)).OriginalValue is string original
        && !ClassDeletionRules.IsDeleted(JsonSerializer.Deserialize<JsonElement>(original));

    private static object? Classification(string? payload)
    {
        if (payload is null) return null;
        using var doc = JsonDocument.Parse(payload);
        string? Read(string key, params string[] allowed) => doc.RootElement.TryGetProperty(key, out var value)
            && value.ValueKind == JsonValueKind.String && allowed.Contains(value.GetString()) ? value.GetString() : null;
        return new
        {
            AllocationScope = Read("allocationScope", "Unit", "Shared", "Unclassified"),
            BusinessUnitId = Read("businessUnitId", "bar", "quadra"),
            ReceiptSource = Read("receiptSource", "PagBankTerminal", "PagVendas", "CourtPix"),
            ReceivingAccount = Read("receivingAccount", "PagBank", "C6")
        };
    }

    /// <summary>
    /// Valor, estado e datas do lançamento, antes e depois, para reconstruir quem mudou o dinheiro.
    /// Só campos enumerados e validados entram; nome, observações e demais textos continuam omitidos.
    /// </summary>
    private static object? FinancialValues(string? payload)
    {
        if (payload is null) return null;
        using var doc = JsonDocument.Parse(payload);
        var root = doc.RootElement;
        string? Allowed(string key, params string[] allowed) => root.TryGetProperty(key, out var value)
            && value.ValueKind == JsonValueKind.String && allowed.Contains(value.GetString()) ? value.GetString() : null;
        string? Date(string key) => root.TryGetProperty(key, out var value) && value.ValueKind == JsonValueKind.String
            && DateOnly.TryParseExact(value.GetString(), "yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture, System.Globalization.DateTimeStyles.None, out var date)
            ? date.ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture) : null;
        string? Month(string key) => root.TryGetProperty(key, out var value) && value.ValueKind == JsonValueKind.String
            && DateOnly.TryParseExact(value.GetString() + "-01", "yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture, System.Globalization.DateTimeStyles.None, out _)
            ? value.GetString() : null;
        string? SourceId() => root.TryGetProperty("sourceId", out var value) && value.ValueKind == JsonValueKind.String
            && Guid.TryParse(value.GetString(), out var id) ? id.ToString() : null;
        decimal? Amount() => root.TryGetProperty("amount", out var value) && value.ValueKind == JsonValueKind.Number
            && value.TryGetDecimal(out var amount) ? amount : null;
        return new
        {
            Direction = Allowed("direction", "Receber", "Pagar"),
            Amount = Amount(),
            DueDate = Date("dueDate"),
            Status = Allowed("status", "Pendente", "Pago", "Cancelado"),
            PaidDate = Date("paidDate"),
            SourceKind = Allowed("sourceKind", "enrollments", "reservations", "projects", "maintenance", "rentalMonths", "barPurchases"),
            SourceId = SourceId(),
            Month = Month("month")
        };
    }

    private static object? SafeValue(string propertyName, object? value) =>
        SensitiveFragments.Any(fragment => propertyName.Contains(fragment, StringComparison.OrdinalIgnoreCase))
            ? "[REDACTED]"
            : value;
}
