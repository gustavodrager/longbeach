using System.Security.Claims;
using LongBeach.Domain.Identity;

namespace LongBeach.Api.Endpoints;

/// <summary>Única definição de quem lê ou escreve informação financeira nas operações.</summary>
public static class FinanceClaims
{
    /// <summary>
    /// A permissão financeira vale para quem a tem diretamente. Contas de equipe gerenciada precisam,
    /// além dela, do menu financeiro e, para escrever, da ação de operar o financeiro.
    /// </summary>
    public static bool Allows(ClaimsPrincipal user, bool write) =>
        (!user.HasClaim("staff_managed", "true") || user.HasClaim("staff_menu", "finance") && (!write || user.HasClaim("staff_action", "finance.operate"))) &&
        user.HasClaim("permission", SystemPermissions.FinanceRead) && (!write || user.HasClaim("permission", SystemPermissions.FinanceWrite));

    /// <summary>
    /// Quem pode listar o que está em aberto e registrar o recebimento: o financeiro com escrita ou o atendente de equipe
    /// gerenciada com o menu e a ação próprios. A permissão sozinha não basta: um perfil Operações sem tipo de acesso
    /// gerenciado nunca chega aqui, e o atendente não ganha leitura do financeiro.
    /// </summary>
    public static bool CanReceive(ClaimsPrincipal user) =>
        Allows(user, true) ||
        user.HasClaim("permission", SystemPermissions.FinanceReceive) && user.HasClaim("staff_managed", "true") &&
        user.HasClaim("staff_menu", "receivables") && user.HasClaim("staff_action", "receivables.operate");
}
