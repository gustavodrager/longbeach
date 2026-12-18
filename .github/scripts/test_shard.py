#!/usr/bin/env python3
"""Divide os testes de integração em partes equilibradas para o CI.

Lê a saída de `dotnet test --list-tests` na entrada padrão e imprime o filtro
`--filter` da parte pedida. A divisão é por classe de teste (os testes de uma
mesma classe ficam sempre juntos) e equilibra o TEMPO estimado por parte, não a
quantidade de testes: poucas classes (barras, acesso da equipe) levam metade do
tempo total. O resultado é determinístico: todas as partes calculam a mesma divisão.

Os pesos abaixo são segundos medidos nos arquivos .trx do CI da main em 18/12/2026
(704 testes, ~794 s). São uma estimativa: classe nova ou ausente da tabela recebe
DEFAULT_SECONDS_PER_TEST por teste. Reatualize a tabela quando uma classe pesada
mudar; um peso defasado só piora o equilíbrio, nunca a cobertura, pois toda classe
listada cai em exatamente uma parte.

Uso: dotnet test ... --list-tests | python3 test_shard.py PARTE TOTAL
"""
import sys

DEFAULT_SECONDS_PER_TEST = 1.1

# A parte 1 também roda testes unitários, verificação de API, auditoria SQL,
# restauração e compilação das ferramentas; começa com essa folga de segundos.
INITIAL_LOAD_SECONDS = {1: 30.0}

CLASS_SECONDS = {
    "LongBeach.IntegrationTests.BarTabsPostgresTests": 97.3,
    "LongBeach.IntegrationTests.StaffAccessPostgresTests": 88.4,
    "LongBeach.IntegrationTests.ClassDeletionHistoryPostgresTests": 67.8,
    "LongBeach.IntegrationTests.BarAuthorizationTests": 55.4,
    "LongBeach.IntegrationTests.BarProfileLimitsTests": 42.0,
    "LongBeach.IntegrationTests.OperationalAuthorizationTests": 29.3,
    "LongBeach.IntegrationTests.ProfileAuthorizationTests": 28.1,
    "LongBeach.IntegrationTests.StaffScopeAuthorizationTests": 25.5,
    "LongBeach.IntegrationTests.BarTabCancellationPostgresTests": 22.8,
    "LongBeach.IntegrationTests.CustomerRegistryPostgresTests": 17.4,
    "LongBeach.IntegrationTests.CustomerGuardianPostgresTests": 15.5,
    "LongBeach.IntegrationTests.ExpenseTests": 14.8,
    "LongBeach.IntegrationTests.CustomerOperationsPostgresTests": 13.5,
    "LongBeach.IntegrationTests.RentalGroupsPostgresTests": 13.1,
    "LongBeach.IntegrationTests.ProductAvailabilityPostgresTests": 12.0,
    "LongBeach.IntegrationTests.BarStockAlertPostgresTests": 11.5,
    "LongBeach.IntegrationTests.ClassDeletionAuthorizationTests": 11.4,
    "LongBeach.IntegrationTests.ClientAccessMigrationPostgresTests": 9.7,
    "LongBeach.IntegrationTests.StaffAccessMigrationPostgresTests": 9.7,
    "LongBeach.IntegrationTests.ClientAccessMethodsPostgresTests": 9.7,
    "LongBeach.IntegrationTests.BillingPostgresTests": 9.4,
    "LongBeach.IntegrationTests.PurchaseReopeningPostgresTests": 9.2,
    "LongBeach.IntegrationTests.FirstAccessApiTests": 8.9,
    "LongBeach.IntegrationTests.CatalogImportAuthorizationTests": 8.4,
    "LongBeach.IntegrationTests.ProfileConsolidationPostgresTests": 7.6,
    "LongBeach.IntegrationTests.PagBankHomologationPostgresTests": 6.7,
    "LongBeach.IntegrationTests.ExpenseAttachmentTests": 6.7,
    "LongBeach.IntegrationTests.BankImportDeduplicationPostgresTests": 6.6,
    "LongBeach.IntegrationTests.BarCatalogIntegrityPostgresTests": 6.2,
    "LongBeach.IntegrationTests.PartnerInvestmentTests": 6.2,
    "LongBeach.IntegrationTests.CustomerProfilesPostgresTests": 5.6,
    "LongBeach.IntegrationTests.PublicSiteHttpTests": 5.4,
    "LongBeach.IntegrationTests.OwnerOverviewHttpTests": 5.3,
    "LongBeach.IntegrationTests.ReceivedInvoicesTests": 5.0,
    "LongBeach.IntegrationTests.PaymentVisibilityEndpointsTests": 4.6,
    "LongBeach.IntegrationTests.BusinessUnitsPostgresTests": 4.5,
    "LongBeach.IntegrationTests.EntryReceiptsPostgresTests": 4.4,
    "LongBeach.IntegrationTests.RecurringReservationsPostgresTests": 4.4,
    "LongBeach.IntegrationTests.OpenReceivablesPostgresTests": 4.3,
    "LongBeach.IntegrationTests.CustomerLeadsAuthorizationTests": 4.2,
    "LongBeach.IntegrationTests.OwnerFullAccessAuthorizationTests": 4.2,
    "LongBeach.IntegrationTests.BarPostgresTests": 4.1,
    "LongBeach.IntegrationTests.OwnerOverviewPostgresTests": 3.6,
    "LongBeach.IntegrationTests.AdministrativePaymentOverviewPostgresTests": 3.6,
    "LongBeach.IntegrationTests.OperationalPostgresTests": 3.4,
    "LongBeach.IntegrationTests.VisitorAccessTests": 3.2,
    "LongBeach.IntegrationTests.BarRecipesPostgresTests": 3.1,
    "LongBeach.IntegrationTests.FinancialReceiptsPostgresTests": 3.1,
    "LongBeach.IntegrationTests.BootstrapExclusiveProfilesPostgresTests": 3.1,
    "LongBeach.IntegrationTests.SingleBarCashPostgresTests": 3.0,
    "LongBeach.IntegrationTests.CourtScheduleRecordsPostgresTests": 3.0,
    "LongBeach.IntegrationTests.C6BillingPostgresTests": 2.7,
    "LongBeach.IntegrationTests.BankImportModePostgresTests": 2.5,
    "LongBeach.IntegrationTests.BillingAuthorizationTests": 2.5,
    "LongBeach.IntegrationTests.AvailableStockPostgresTests": 2.3,
    "LongBeach.IntegrationTests.PortalChargesPostgresTests": 2.3,
    "LongBeach.IntegrationTests.BarChecklistPostgresTests": 2.0,
    "LongBeach.IntegrationTests.BarShoppingListPostgresTests": 1.9,
    "LongBeach.IntegrationTests.ProductionOwnerBootstrapTests": 1.9,
    "LongBeach.IntegrationTests.BarCashHttpContractPostgresTests": 1.8,
    "LongBeach.IntegrationTests.GradeImportPostgresTests": 1.7,
    "LongBeach.IntegrationTests.ClientPortalPostgresTests": 1.6,
    "LongBeach.IntegrationTests.PublicSitePostgresTests": 1.6,
    "LongBeach.IntegrationTests.TeachingPostgresTests": 1.3,
    "LongBeach.IntegrationTests.CurrentSessionPostgresTests": 1.3,
    "LongBeach.IntegrationTests.RentalGroupImportPostgresTests": 1.3,
    "LongBeach.IntegrationTests.CurrentFinancialPositionTests": 1.2,
    "LongBeach.IntegrationTests.ApiTests": 1.2,
    "LongBeach.IntegrationTests.BillingSubscriptionRecoveryTests": 1.2,
    "LongBeach.IntegrationTests.PasswordChangeApiTests": 1.1,
    "LongBeach.IntegrationTests.ProductStockPostgresTests": 1.0,
    "LongBeach.IntegrationTests.EdiRecoveryPostgresTests": 1.0,
    "LongBeach.IntegrationTests.OperationalAuditPostgresTests": 0.9,
    "LongBeach.IntegrationTests.FinancialHistoryPostgresTests": 0.5,
    "LongBeach.IntegrationTests.GoogleAllowedOwnerBootstrapperTests": 0.5,
    "LongBeach.IntegrationTests.SefazDfeCollectorTests": 0.3,
    "LongBeach.IntegrationTests.GoogleOwnerVerifierTests": 0.3,
    "LongBeach.IntegrationTests.PagVendasCatalogPostgresTests": 0.1,
    "LongBeach.IntegrationTests.CurrentSessionCredentialTests": 0.1,
    "LongBeach.IntegrationTests.DirectSaleWriteProblemTests": 0.0,
    "LongBeach.IntegrationTests.BarConcurrencyResponseTests": 0.0,
    "LongBeach.IntegrationTests.FinanceClaimsTests": 0.0,
    "LongBeach.IntegrationTests.GoogleEmailAllowlistTests": 0.0,
}


def classes_from_listing(lines):
    counts = {}
    started = False
    for raw in lines:
        line = raw.rstrip("\n")
        if "The following Tests are available" in line:
            started = True
            continue
        if not started or not line.startswith("    "):
            continue
        name = line.strip().split("(", 1)[0]
        if "." not in name:
            continue
        test_class = name.rsplit(".", 1)[0]
        counts[test_class] = counts.get(test_class, 0) + 1
    return counts


def estimated_seconds(test_class, count):
    return CLASS_SECONDS.get(test_class, count * DEFAULT_SECONDS_PER_TEST)


def split(counts, total):
    shards = [[] for _ in range(total)]
    loads = [INITIAL_LOAD_SECONDS.get(index + 1, 0.0) for index in range(total)]
    sizes = [0] * total
    weighted = {name: estimated_seconds(name, count) for name, count in counts.items()}
    # Maiores primeiro, sempre na parte menos carregada; o desempate por nome mantém o resultado estável.
    for test_class in sorted(counts, key=lambda name: (-weighted[name], name)):
        target = min(range(total), key=lambda index: (loads[index], index))
        shards[target].append(test_class)
        loads[target] += weighted[test_class]
        sizes[target] += counts[test_class]
    return shards, sizes, loads


def main():
    part, total = int(sys.argv[1]), int(sys.argv[2])
    if not 1 <= part <= total:
        sys.exit(f"Parte inválida: {part}/{total}")
    counts = classes_from_listing(sys.stdin)
    if not counts:
        sys.exit("Nenhum teste encontrado na listagem; confira a saída de dotnet test --list-tests.")
    shards, sizes, loads = split(counts, total)
    selected = shards[part - 1]
    if not selected:
        sys.exit(f"A parte {part}/{total} ficou sem testes.")
    print(
        f"Parte {part}/{total}: {len(selected)} classes, {sizes[part - 1]} testes, "
        f"~{loads[part - 1]:.0f}s estimados (total {sum(sizes)} testes em {len(counts)} classes; "
        f"{sum(1 for name in counts if name not in CLASS_SECONDS)} sem peso medido).",
        file=sys.stderr,
    )
    # O ponto final evita que uma classe selecione outra cujo nome comece igual.
    print("|".join(f"FullyQualifiedName~{test_class}." for test_class in selected))


if __name__ == "__main__":
    main()
