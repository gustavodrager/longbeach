namespace LongBeach.Domain.Identity;

public static class SystemRoles
{
    public const string Manager = "Manager";
    public const string Teacher = "Teacher";
    public const string Operations = "Operations";
    public const string Student = "Student";
    public static readonly IReadOnlyCollection<string> All = [Manager, Teacher, Operations, Student];

    public static bool IsValid(string role) => All.Contains(role, StringComparer.Ordinal);
}

public static class SystemPermissions
{
    public const string MessagingRead = "messaging:read";
    public const string MessagingOperate = "messaging:operate";
    public const string MessagingManage = "messaging:manage";
    public const string CustomersRead = "customers:read";
    public const string CustomersWrite = "customers:write";
    public const string CustomersMerge = "customers:merge";
    public const string ReceivedInvoicesManage = "fiscal:invoices:manage";
    public const string BarStockOutput = "bar:stock:output";
    public const string BarStockRead = "bar:stock:read";
    public const string BarStockManage = "bar:stock:manage";
    public const string BarCashOperate = "bar:cash:operate";
    public const string BarSupervise = "bar:supervise";
    public const string BarRefundApprove = "bar:refund:approve";
    public const string BarSalesRead = "bar:sales:read";
    public const string BarSalesOperate = "bar:sales:operate";
    public const string BarFinanceRead = "bar:finance:read";
    public const string BarPurchasesManage = "bar:purchases:manage";
    public const string BarCatalogRead = "bar:catalog:read";
    public const string BarCatalogWrite = "bar:catalog:write";
    public const string StudentsRead = "students:read";
    public const string StudentsWrite = "students:write";
    public const string EmployeesRead = "employees:read";
    public const string EmployeesWrite = "employees:write";
    public const string InventoryRead = "inventory:read";
    public const string InventoryWrite = "inventory:write";
    public const string InventoryAdjust = "inventory:adjust";
    public const string ProjectsRead = "projects:read";
    public const string ProjectsWrite = "projects:write";
    public const string FinanceRead = "finance:read";
    public const string FinanceWrite = "finance:write";
    /// <summary>Registrar recebimento integral de lançamentos a receber, sem ler o restante do financeiro. Só vale com o menu e a ação do atendente.</summary>
    public const string FinanceReceive = "finance:receive";
    public const string UsersManage = "users:manage";
    public const string AuditRead = "audit:read";

    public static readonly IReadOnlyCollection<string> All =
    [
        MessagingRead, MessagingOperate, MessagingManage,
        BarCatalogRead, BarCatalogWrite, BarStockOutput, BarStockRead, BarStockManage, BarCashOperate, BarSupervise,
        BarRefundApprove, BarSalesRead, BarSalesOperate, BarFinanceRead, BarPurchasesManage,
        CustomersRead, CustomersWrite, CustomersMerge,
        StudentsRead, StudentsWrite,
        EmployeesRead, EmployeesWrite,
        InventoryRead, InventoryWrite, InventoryAdjust,
        ProjectsRead, ProjectsWrite,
        FinanceRead, FinanceWrite, FinanceReceive, ReceivedInvoicesManage,
        UsersManage, AuditRead
    ];
}
