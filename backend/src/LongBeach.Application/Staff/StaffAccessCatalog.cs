using LongBeach.Contracts.Staff;
using LongBeach.Domain.Identity;

namespace LongBeach.Application.Staff;

public static class StaffAccessCatalog
{
    public static readonly string[] TypeIds = ["bar", "professor", "atendente", "gestor"];
    private static readonly string[] Operations = ["atendente", "gestor"];
    private static readonly string[] Management = ["gestor"];
    private static readonly string[] Bar = ["bar", "atendente", "gestor"];
    private static readonly string[] Teaching = ["professor", "gestor"];
    // Áreas retiradas do produto (ADR-030). Tipos gravados e o seed do banco continuam citando estes ids, então eles
    // ficam na lista completa e são ignorados na leitura. Tirá-los da lista mudaria o HasData e bloquearia contas.
    private static readonly string[] Retired = [
        "messaging","messaging.sends","messaging.automation","agenda.requests","materials","projects","maintenance",
        "messaging.operate","messaging.sends.operate","messaging.automation.operate","agenda.requests.operate","materials.operate","materials.adjust","projects.operate","maintenance.operate"];
    public static string[] Active(IEnumerable<string> ids) => ids.Where(id=>!Retired.Contains(id)).ToArray();
    private static readonly StaffMenuDefinition[] AllMenus = [
        new("bar.sell","Vender","Bar","/atendimento/vender",Bar), new("bar.tabs","Comandas","Bar","/atendimento/comandas",Bar),
        new("bar.orders","Pedidos","Bar","/atendimento/pedidos",Bar), new("bar.receive","Receber","Bar","/atendimento/receber",Bar), new("bar.cash","Meu caixa","Bar","/bar/caixa",Bar),
        new("teaching.today","Aulas de hoje","Minhas aulas","/professor",Teaching),new("teaching.classes","Minhas turmas","Minhas aulas","/professor/turmas",Teaching),new("teaching.attendance","Presenças","Minhas aulas","/professor/presencas",Teaching),
        new("overview","Visão geral","Arena","/",Operations),new("customers","Clientes","Arena","/clientes",Operations),
        new("messaging","Conversas","WhatsApp","/whatsapp",Operations),new("messaging.sends","Envios","WhatsApp","/whatsapp/envios",Operations),new("messaging.automation","Automação","WhatsApp","/whatsapp/automacao",Management),
        new("agenda","Agenda","Arena","/agenda",Operations),new("agenda.settings","Quadras e horários","Agenda","/agenda/funcionamento",Management),new("agenda.requests","Solicitações","Agenda","/solicitacoes-clientes",Operations),
        new("recurring","Mensalistas","Arena","/mensalistas",Operations),new("classes","Turmas","Aulas","/escola",Operations),new("students","Alunos","Aulas","/alunos",Operations),new("enrollments","Matrículas","Aulas","/escola/matriculas",Operations),new("presences","Presenças da escola","Aulas","/escola/presencas",Operations),
        new("materials","Materiais","Arena","/administracao/materiais",Operations),new("receivables","A receber da arena","Arena","/atendimento/a-receber",Operations),new("projects","Projetos","Arena","/projetos",Operations),new("maintenance","Manutenção","Arena","/manutencao",Operations),
        new("finance","Financeiro","Gestão","/financeiro",Management),new("stock","Estoque e compras","Gestão","/bar/produtos",Management),new("reports","Relatórios","Gestão","/bar/indicadores",Management),new("administration","Administração","Gestão","/importacoes",Management)
    ];
    private static readonly StaffActionDefinition[] AllActions = AllMenus.Where(m=>!m.Id.StartsWith("teaching.",StringComparison.Ordinal)).SelectMany(m=>
        m.Id.StartsWith("bar.",StringComparison.Ordinal) ? new[]{new StaffActionDefinition(m.Id,m.Label,m.Id,m.TypeIds)} :
        m.Id is "overview" or "reports" ? [] : new[]{new StaffActionDefinition(m.Id+".operate",m.Id=="receivables"?"Registrar recebimento":"Alterar",m.Id,m.TypeIds)})
        .Concat([new("teaching.presence","Registrar presença","teaching.attendance",Teaching),new("bar.supervise","Supervisionar comandas e caixas","bar.tabs",Management),new("bar.refund","Estornar recebimentos","bar.receive",Management),
            new("customers.merge","Unificar clientes","customers",Management,["customers.operate"]),new("materials.adjust","Corrigir saldo de materiais","materials",Management,["materials.operate"]),new("stock.fiscal","Importar notas fiscais","stock",Management,["stock.operate"])])
        .ToArray();
    public static readonly StaffMenuDefinition[] Menus = AllMenus.Where(m=>!Retired.Contains(m.Id)).ToArray();
    public static readonly StaffActionDefinition[] Actions = AllActions.Where(a=>!Retired.Contains(a.Id)).ToArray();
    public static StaffAccessCatalogResponse Response() => new(Menus, Actions);
    public static string Role(string type) => type switch { "professor"=>SystemRoles.Teacher,"gestor"=>SystemRoles.Manager,"bar" or "atendente"=>SystemRoles.Operations,_=>throw new StaffAccessException("Tipo de acesso inválido.") };
    public static Guid Id(string type) => type switch {"bar"=>Guid.Parse("671612c0-e086-4bc1-92ed-000000000001"),"professor"=>Guid.Parse("671612c0-e086-4bc1-92ed-000000000002"),"atendente"=>Guid.Parse("671612c0-e086-4bc1-92ed-000000000003"),"gestor"=>Guid.Parse("671612c0-e086-4bc1-92ed-000000000004"),_=>throw new StaffAccessException("Tipo de acesso inválido.")};
    public static void Validate(string type, string[]? menus, string[]? actions)
    {
        _ = Role(type);
        if (menus is null || actions is null || menus.Length>80 || actions.Length>120 || menus.Distinct(StringComparer.Ordinal).Count()!=menus.Length || actions.Distinct(StringComparer.Ordinal).Count()!=actions.Length ||
            menus.Any(m=>!Menus.Any(x=>x.Id==m&&x.TypeIds.Contains(type))) || actions.Any(a=>!Actions.Any(x=>x.Id==a&&x.TypeIds.Contains(type))))
            throw new StaffAccessException("Escolha os menus e ações disponíveis para este tipo.");
        foreach(var a in actions.Select(id=>Actions.Single(x=>x.Id==id)))
        {
            if (!menus.Contains(a.MenuId))
                throw new StaffAccessException("Uma ação precisa do seu menu habilitado.");
            if(a.RequiresActions?.Any(required=>!actions.Contains(required)) is true)
                throw new StaffAccessException("Habilite a ação de alterar do mesmo menu antes de conceder esta operação administrativa.");
        }
        if(menus.Any(m=>m is "bar.sell" or "bar.orders" or "bar.receive" or "bar.cash" && !actions.Contains(m)))
            throw new StaffAccessException("Vender, Pedidos, Receber e Caixa exigem sua ação de atendimento habilitada.");
        if(menus.Contains("receivables") && !actions.Contains("receivables.operate"))
            throw new StaffAccessException("A receber da arena exige a ação de registrar recebimento habilitada.");
        if (menus.Length==0 || Home(menus,actions)=="/conta") throw new StaffAccessException("Escolha pelo menos uma área de consulta ou habilite sua ação de atendimento.");
    }
    public static StaffAccessType Default(string type)
    {
        var menus=Menus.Where(m=>m.TypeIds.Contains(type)).Select(m=>m.Id).ToArray();
        var actions=Actions.Where(a=>a.TypeIds.Contains(type)).Select(a=>a.Id).ToArray();
        return new(Id(type),type,type switch{"bar"=>"Bar","professor"=>"Professor","atendente"=>"Atendente",_=>"Gestor"},Role(type),menus,actions);
    }
    public static string Home(string[] menus,string[]? actions=null) => menus.Contains("overview") ? "/" : Menus.FirstOrDefault(m=>menus.Contains(m.Id) && (m.Id is not ("bar.sell" or "bar.orders" or "bar.receive" or "bar.cash") || actions?.Contains(m.Id) is true) && (m.Id != "receivables" || actions?.Contains("receivables.operate") is true))?.Path ?? "/conta";
    // Opções acrescentadas depois do modelo inicial. O seed do banco (HasData) é congelado sem elas: um tipo já gravado só
    // ganha uma opção quando o dono a habilita em Equipe, e acrescentar uma opção ao catálogo não exige migration.
    private static readonly string[] AddedAfterSeed = ["receivables", "receivables.operate"];
    public static StaffAccessType SeedDefault(string type)
    {
        // Built from the complete lists, in their original order, so the seeded arrays never move.
        var full = Default(type);
        var menus=AllMenus.Where(m=>m.TypeIds.Contains(type)).Select(m=>m.Id).Except(AddedAfterSeed).ToArray();
        var actions=AllActions.Where(a=>a.TypeIds.Contains(type)).Select(a=>a.Id).Except(AddedAfterSeed).ToArray();
        return new(full.Id, full.Code, full.Name, full.Role, menus, actions);
    }
    public static string[] Permissions(StaffAccessType type)
    {
        var menus=Active(type.Menus);var actions=Active(type.Actions);
        Validate(type.Code,menus,actions);
        if(type.Role!=Role(type.Code))throw new StaffAccessException("Perfil incompatível com o tipo de acesso.");
        var p=new HashSet<string>(StringComparer.Ordinal);
        void Add(params string[] values){foreach(var v in values)p.Add(v);}
        foreach(var m in menus)
        {
            bool write=actions.Contains(m.StartsWith("bar.",StringComparison.Ordinal)?m:m+".operate");
            switch(m)
            {
                case "bar.sell":case "bar.tabs":case "bar.orders":case "bar.receive": Add(SystemPermissions.BarCatalogRead,SystemPermissions.BarSalesRead,SystemPermissions.BarCashOperate);if(write)Add(SystemPermissions.BarSalesOperate);break;
                case "bar.cash":Add(SystemPermissions.BarSalesRead,SystemPermissions.BarCashOperate);break;
                case "customers":Add(SystemPermissions.CustomersRead);if(write)Add(SystemPermissions.CustomersWrite);break;
                case "agenda":case "agenda.settings":case "recurring":Add(SystemPermissions.ProjectsRead,SystemPermissions.StudentsRead,SystemPermissions.EmployeesRead);if(write)Add(SystemPermissions.ProjectsWrite);break;
                case "classes":case "students":case "enrollments":case "presences":Add(SystemPermissions.StudentsRead,SystemPermissions.EmployeesRead);if(m=="classes")Add(SystemPermissions.ProjectsRead);if(write)Add(SystemPermissions.StudentsWrite);break;
                // Só registra recebimento: não lê despesas nem o restante do financeiro e não estorna.
                case "receivables":if(write)Add(SystemPermissions.FinanceReceive);break;
                case "finance":Add(SystemPermissions.FinanceRead);if(write)Add(SystemPermissions.FinanceWrite);break;
                case "stock":Add(SystemPermissions.BarCatalogRead,SystemPermissions.BarCatalogWrite,SystemPermissions.BarStockRead,SystemPermissions.BarFinanceRead,SystemPermissions.BarPurchasesManage);if(write)Add(SystemPermissions.BarStockManage,SystemPermissions.BarStockOutput);break;
                case "reports":Add(SystemPermissions.FinanceRead,SystemPermissions.BarFinanceRead);break;
                case "administration":Add(SystemPermissions.EmployeesRead,SystemPermissions.AuditRead,SystemPermissions.UsersManage);break;
            }
        }
        if(actions.Contains("bar.supervise"))Add(SystemPermissions.BarSupervise);
        if(actions.Contains("bar.refund"))Add(SystemPermissions.BarRefundApprove);
        if(actions.Contains("customers.merge"))Add(SystemPermissions.CustomersMerge);
        if(actions.Contains("stock.fiscal"))Add(SystemPermissions.ReceivedInvoicesManage);
        return p.Intersect(ProfileAccess.Grants[type.Role],StringComparer.Ordinal).Order(StringComparer.Ordinal).ToArray();
    }
}
