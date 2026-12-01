#!/usr/bin/env python3
"""Divide os testes de integração em partes equilibradas para o CI.

Lê a saída de `dotnet test --list-tests` na entrada padrão e imprime o filtro
`--filter` da parte pedida. A divisão é por classe de teste (os testes de uma
mesma classe ficam sempre juntos) e equilibra a quantidade de testes por parte.
O resultado é determinístico: todas as partes calculam a mesma divisão.

Uso: dotnet test ... --list-tests | python3 test_shard.py PARTE TOTAL
"""
import sys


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


def split(counts, total):
    shards = [[] for _ in range(total)]
    sizes = [0] * total
    for test_class, count in sorted(counts.items(), key=lambda item: (-item[1], item[0])):
        target = min(range(total), key=lambda index: (sizes[index], index))
        shards[target].append(test_class)
        sizes[target] += count
    return shards, sizes


def main():
    part, total = int(sys.argv[1]), int(sys.argv[2])
    if not 1 <= part <= total:
        sys.exit(f"Parte inválida: {part}/{total}")
    counts = classes_from_listing(sys.stdin)
    if not counts:
        sys.exit("Nenhum teste encontrado na listagem; confira a saída de dotnet test --list-tests.")
    shards, sizes = split(counts, total)
    selected = shards[part - 1]
    if not selected:
        sys.exit(f"A parte {part}/{total} ficou sem testes.")
    print(
        f"Parte {part}/{total}: {len(selected)} classes, {sizes[part - 1]} testes "
        f"(total {sum(sizes)} testes em {len(counts)} classes).",
        file=sys.stderr,
    )
    # O ponto final evita que uma classe selecione outra cujo nome comece igual.
    print("|".join(f"FullyQualifiedName~{test_class}." for test_class in selected))


if __name__ == "__main__":
    main()
