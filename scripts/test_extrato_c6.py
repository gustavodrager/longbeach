import importlib.util
from pathlib import Path
import unittest
spec = importlib.util.spec_from_file_location('c6', Path(__file__).with_name('converter-extrato-c6-para-csv.py'))
c6 = importlib.util.module_from_spec(spec); spec.loader.exec_module(c6)
HEAD = '﻿EXTRATO DE CONTA CORRENTE C6 BANK\n\nAgência: 1 / Conta: 000\n\nExtrato de 01/11/2026 a 30/11/2026\n\n\nData Lançamento,Data Contábil,Título,Descrição,Entrada(R$),Saída(R$),Saldo do Dia(R$)\n'
A = '01/11/2026,01/11/2026,Pix recebido de Fulano,Pix recebido de Fulano,50.00,0.00,100.00'
B = '01/11/2026,01/11/2026,Pix enviado para Loja,TRANSF ENVIADA PIX,0.00,20.50,129.50'
C = '02/11/2026,02/11/2026,Pix recebido de Fulano,Pix recebido de Fulano,50.00,0.00,179.50'
class C6ConverterTests(unittest.TestCase):
    def test_values_signs_and_balance_only_on_the_last_line(self):
        out = c6.convert(HEAD + '\n'.join([A, B, C]))
        self.assertEqual([r[2] for r in out], ['50,00', '-20,50', '50,00'])
        self.assertEqual([r[4] for r in out], ['', '', '179,50'])
        self.assertEqual(out[0][0], '01/11/2026')
    def test_ids_do_not_depend_on_the_period_or_the_balance(self):
        short = c6.convert(HEAD + '\n'.join([A, B]))
        longer = c6.convert(HEAD + '\n'.join([A, B.replace('129.50', '999.99'), C]))
        self.assertEqual([r[3] for r in short], [r[3] for r in longer][:2])
    def test_identical_lines_get_distinct_stable_ids(self):
        out = c6.convert(HEAD + '\n'.join([A, A]))
        self.assertEqual(len({r[3] for r in out}), 2)
        self.assertEqual(out[0][3], c6.convert(HEAD + A)[0][3])
    def test_row_order_does_not_change_the_ids(self):
        oldest_first = c6.convert(HEAD + '\n'.join([A, B, A, C]))
        newest_first = c6.convert(HEAD + '\n'.join([C, A, B, A]))
        self.assertEqual(sorted(r[3] for r in oldest_first), sorted(r[3] for r in newest_first))
    def test_id_formula_is_frozen_for_already_imported_months(self):
        expected = 'C6-' + c6.hashlib.sha256(('|'.join(A.split(',')[:6]) + '|1').encode()).hexdigest()[:24]
        self.assertEqual(c6.convert(HEAD + A)[0][3], expected)
    def test_rejects_unknown_header_empty_and_inconsistent_rows(self):
        for text in ['Data,Valor\n1,2', HEAD, HEAD + '01/11/2026,01/11/2026,X,Y,10.00,5.00,1.00', HEAD + '01/11/2026,01/11/2026,X,Y,0.00,0.00,1.00']:
            with self.assertRaises(ValueError): c6.convert(text)
if __name__ == '__main__': unittest.main()
