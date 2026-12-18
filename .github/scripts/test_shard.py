#!/usr/bin/env python3
"""Divide os testes de integração em partes equilibradas para o CI.

Lê a saída de `dotnet test --list-tests` na entrada padrão e imprime o filtro
`--filter` da parte pedida. A divisão é por classe de teste (os testes de uma
mesma classe ficam sempre juntos) e equilibra o TEMPO estimado por parte, não a
quantidade de testes: poucas classes (comanda do bar, acesso da equipe) levam quase metade do
tempo total. O resultado é determinístico: todas as partes calculam a mesma divisão.

Os pesos abaixo são segundos médios de duas execuções do CI (18/12/2026, arquivos .trx,
704 testes, ~765 s). São uma estimativa: classe nova ou ausente da tabela recebe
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
    "LongBeach.IntegrationTests.BarTabsPostgresTests": 85.8,
    "LongBeach.IntegrationTests.StaffAccessPostgresTests": 84.9,
    "LongBeach.IntegrationTests.ClassDeletionHistoryPostgresTests": 59.2,
    "LongBeach.IntegrationTests.BarAuthorizationTests": 56.5,
    "LongBeach.IntegrationTests.BarProfileLimitsTests": 41.9,
    "LongBeach.IntegrationTests.ProfileAuthorizationTests": 33.3,
    "LongBeach.IntegrationTests.OperationalAuthorizationTests": 26.6,
    "LongBeach.IntegrationTests.StaffScopeAuthorizationTests": 25.5,
    "LongBeach.IntegrationTests.CustomerRegistryPostgresTests": 22.0,
    "LongBeach.IntegrationTests.BarTabCancellationPostgresTests": 19.5,
    "LongBeach.IntegrationTests.ProductAvailabilityPostgresTests": 15.8,
    "LongBeach.IntegrationTests.CustomerGuardianPostgresTests": 14.2,
    "LongBeach.IntegrationTests.RentalGroupsPostgresTests": 13.0,
    "LongBeach.IntegrationTests.CustomerOperationsPostgresTests": 12.7,
    "LongBeach.IntegrationTests.ExpenseTests": 12.4,
    "LongBeach.IntegrationTests.PurchaseReopeningPostgresTests": 11.6,
    "LongBeach.IntegrationTests.ClassDeletionAuthorizationTests": 10.3,
    "LongBeach.IntegrationTests.BarStockAlertPostgresTests": 10.1,
    "LongBeach.IntegrationTests.CustomerProfilesPostgresTests": 9.6,
    "LongBeach.IntegrationTests.BarCatalogIntegrityPostgresTests": 8.4,
    "LongBeach.IntegrationTests.ClientAccessMigrationPostgresTests": 8.3,
    "LongBeach.IntegrationTests.StaffAccessMigrationPostgresTests": 7.9,
    "LongBeach.IntegrationTests.CatalogImportAuthorizationTests": 7.8,
    "LongBeach.IntegrationTests.FirstAccessApiTests": 7.3,
    "LongBeach.IntegrationTests.ProfileConsolidationPostgresTests": 6.8,
    "LongBeach.IntegrationTests.ClientAccessMethodsPostgresTests": 6.5,
    "LongBeach.IntegrationTests.OwnerOverviewHttpTests": 6.4,
    "LongBeach.IntegrationTests.ExpenseAttachmentTests": 6.2,
    "LongBeach.IntegrationTests.PartnerInvestmentTests": 6.1,
    "LongBeach.IntegrationTests.BillingPostgresTests": 5.6,
    "LongBeach.IntegrationTests.PagBankHomologationPostgresTests": 5.6,
    "LongBeach.IntegrationTests.BankImportDeduplicationPostgresTests": 5.4,
    "LongBeach.IntegrationTests.EntryReceiptsPostgresTests": 5.4,
    "LongBeach.IntegrationTests.ReceivedInvoicesTests": 4.9,
    "LongBeach.IntegrationTests.PublicSiteHttpTests": 4.8,
    "LongBeach.IntegrationTests.AdministrativePaymentOverviewPostgresTests": 4.6,
    "LongBeach.IntegrationTests.PaymentVisibilityEndpointsTests": 4.5,
    "LongBeach.IntegrationTests.OperationalPostgresTests": 4.2,
    "LongBeach.IntegrationTests.RecurringReservationsPostgresTests": 4.1,
    "LongBeach.IntegrationTests.BarPostgresTests": 4.0,
    "LongBeach.IntegrationTests.OpenReceivablesPostgresTests": 4.0,
    "LongBeach.IntegrationTests.BusinessUnitsPostgresTests": 3.8,
    "LongBeach.IntegrationTests.CustomerLeadsAuthorizationTests": 3.8,
    "LongBeach.IntegrationTests.OwnerFullAccessAuthorizationTests": 3.7,
    "LongBeach.IntegrationTests.BootstrapExclusiveProfilesPostgresTests": 3.2,
    "LongBeach.IntegrationTests.OwnerOverviewPostgresTests": 3.2,
    "LongBeach.IntegrationTests.VisitorAccessTests": 3.1,
    "LongBeach.IntegrationTests.CourtScheduleRecordsPostgresTests": 3.0,
    "LongBeach.IntegrationTests.FinancialReceiptsPostgresTests": 2.9,
    "LongBeach.IntegrationTests.SingleBarCashPostgresTests": 2.8,
    "LongBeach.IntegrationTests.AvailableStockPostgresTests": 2.6,
    "LongBeach.IntegrationTests.BankImportModePostgresTests": 2.5,
    "LongBeach.IntegrationTests.FinancialHistoryPostgresTests": 2.5,
    "LongBeach.IntegrationTests.BarChecklistPostgresTests": 2.4,
    "LongBeach.IntegrationTests.ClientPortalPostgresTests": 2.4,
    "LongBeach.IntegrationTests.BarRecipesPostgresTests": 2.2,
    "LongBeach.IntegrationTests.BillingAuthorizationTests": 2.2,
    "LongBeach.IntegrationTests.PortalChargesPostgresTests": 2.2,
    "LongBeach.IntegrationTests.BarCashHttpContractPostgresTests": 1.9,
    "LongBeach.IntegrationTests.BarShoppingListPostgresTests": 1.8,
    "LongBeach.IntegrationTests.C6BillingPostgresTests": 1.7,
    "LongBeach.IntegrationTests.GradeImportPostgresTests": 1.6,
    "LongBeach.IntegrationTests.ProductionOwnerBootstrapTests": 1.6,
    "LongBeach.IntegrationTests.PublicSitePostgresTests": 1.4,
    "LongBeach.IntegrationTests.BillingSubscriptionRecoveryTests": 1.2,
    "LongBeach.IntegrationTests.CurrentSessionPostgresTests": 1.2,
    "LongBeach.IntegrationTests.RentalGroupImportPostgresTests": 1.2,
    "LongBeach.IntegrationTests.TeachingPostgresTests": 1.2,
    "LongBeach.IntegrationTests.ApiTests": 1.1,
    "LongBeach.IntegrationTests.CurrentFinancialPositionTests": 1.1,
    "LongBeach.IntegrationTests.PasswordChangeApiTests": 1.1,
    "LongBeach.IntegrationTests.ProductStockPostgresTests": 1.1,
    "LongBeach.IntegrationTests.EdiRecoveryPostgresTests": 0.9,
    "LongBeach.IntegrationTests.OperationalAuditPostgresTests": 0.8,
    "LongBeach.IntegrationTests.GoogleAllowedOwnerBootstrapperTests": 0.4,
    "LongBeach.IntegrationTests.GoogleOwnerVerifierTests": 0.3,
    "LongBeach.IntegrationTests.SefazDfeCollectorTests": 0.3,
    "LongBeach.IntegrationTests.BarConcurrencyResponseTests": 0.1,
    "LongBeach.IntegrationTests.CurrentSessionCredentialTests": 0.1,
    "LongBeach.IntegrationTests.PagVendasCatalogPostgresTests": 0.1,
    "LongBeach.IntegrationTests.DirectSaleWriteProblemTests": 0.0,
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
