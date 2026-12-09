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
}
