#!/usr/bin/env python3
"""Converte o extrato de conta corrente do C6 (CSV com cabeçalho institucional) para o CSV do painel Importações.

Saída: Data;Descrição;Valor;ID;Saldo. O C6 não traz ID de transação. O ID é um hash de data de lançamento, data contábil,
título, descrição, entrada, saída e da ordem entre linhas idênticas. Não depende do saldo nem do período do arquivo, então
exportações cumulativas (dia 25, dia 28, mês inteiro) produzem os mesmos IDs e não duplicam ao importar.
A ordem das linhas no arquivo não muda o conjunto de IDs: linhas idênticas recebem 1, 2, 3… e são iguais entre si.
Não mude a fórmula do ID: novembro e dezembro de 2026 já foram importados com ela, e um ID novo duplicaria esses
movimentos numa reimportação. Se o C6 passar a reescrever a data contábil ou o título de um movimento já exportado,
a prévia do painel mostra os novos como "novos"; confira antes de confirmar.
O saldo (Saldo do Dia) vai só na última linha: uma posição por arquivo.

No painel, escolha o banco C6 e use sempre a mesma identificação de conta (campo "Número da conta no CSV"):
ela entra no hash da origem de cada movimento. Em novembro e dezembro de 2026 foi usada "C6 Quadra".
"""
import argparse
import csv
import hashlib
from decimal import Decimal
from pathlib import Path

HEADER = ['Data Lançamento', 'Data Contábil', 'Título', 'Descrição', 'Entrada(R$)', 'Saída(R$)', 'Saldo do Dia(R$)']


def money(value):
    return f'{value:.2f}'.replace('.', ',')


def convert(text):
    lines = text.lstrip('﻿').splitlines()
    start = next((i for i, line in enumerate(lines) if line.startswith('Data Lan')), None)
    if start is None or next(csv.reader([lines[start]])) != HEADER:
        raise ValueError('Cabeçalho do extrato C6 não reconhecido.')
    rows = [r for r in csv.reader(lines[start + 1:]) if r and r[0]]
    if not rows:
        raise ValueError('O extrato não tem movimentos.')
    seen, out = {}, []
    for r in rows:
        if len(r) != 7:
            raise ValueError(f'Linha com {len(r)} colunas em vez de 7: {r}')
        entrada, saida = Decimal(r[4]), Decimal(r[5])
        if (entrada > 0) == (saida > 0):
            raise ValueError(f'Entrada e saída incompatíveis: {r}')
        key = tuple(r[:6])
        seen[key] = seen.get(key, 0) + 1
        identity = 'C6-' + hashlib.sha256(('|'.join(key) + f'|{seen[key]}').encode()).hexdigest()[:24]
        out.append([r[0], r[2].replace(';', ','), money(entrada - saida), identity, ''])
    out[-1][4] = money(Decimal(rows[-1][6]))
    return out


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('source', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    out = convert(args.source.read_text(encoding='utf-8-sig'))
    with args.output.open('w', encoding='utf-8', newline='') as f:
        writer = csv.writer(f, delimiter=';')
        writer.writerow(['Data', 'Descrição', 'Valor', 'ID', 'Saldo'])
        writer.writerows(out)
    print(f'{len(out)} movimentos; saldo {out[-1][4]} em {out[-1][0]}')
