import { useEffect, useState } from 'react'
import { ContextLink, Disclosure } from '../../components/managementUi'
import { hasPermission } from '../auth/access'
import { useAuth } from '../auth/authContext'
import { assignCustomerUser, canManageCustomerUsers, useCustomerCommand, useCustomerLinks, useCustomerUsers, type Customer, type CustomerLink, type CustomerUserChoice } from './api'

const sourcePermissions: Record<string, string> = { students: 'students:read', rentalMembers: 'projects:read', rentalGroups: 'projects:read', reservations: 'projects:read', tabs: 'bar:sales:read', barTabs: 'bar:sales:read', sales: 'bar:sales:read', barSales: 'bar:sales:read' }
function sourcePath(link: CustomerLink) {
  if (link.kind === 'students') return `/alunos/${link.sourceId}`
  if (link.kind === 'rentalMembers' && link.parentId) return `/mensalistas/${link.parentId}?secao=integrantes`
  if (link.kind === 'rentalGroups') return `/mensalistas/${link.sourceId}`
  if (link.kind === 'reservations') return `/agenda/${link.sourceId}`
  if (link.kind === 'tabs' || link.kind === 'barTabs') return `/atendimento/comandas/${link.sourceId}`
  return null
}
const sourceLabels: Record<string, string> = { students: 'Aluno', rentalMembers: 'Grupo mensalista', rentalGroups: 'Grupo mensalista', reservations: 'Reserva', tabs: 'Comanda', barTabs: 'Comanda', sales: 'Venda anterior', barSales: 'Venda anterior' }
export function CustomerLinks({ customer, enabled = true }: { customer: Customer; enabled?: boolean }) {
  const { user } = useAuth()
  const canSeeSources = Object.values(sourcePermissions).some(permission => hasPermission(user, permission))
  const query = useCustomerLinks(customer.id, canSeeSources && enabled)
  const links = query.data?.filter(link => sourcePermissions[link.kind] && hasPermission(user, sourcePermissions[link.kind])) ?? []
  return <>
    {canSeeSources ? <section className="customer-activity-links">{query.isFetching && <p role="status">Consultando atividades…</p>}{query.isError ? <p role="alert">Não foi possível consultar as atividades. <button className="text-button" type="button" onClick={() => void query.refetch()}>Tentar novamente</button></p> : query.data && <>{links.map(link => { const path = sourcePath(link); return path ? <p key={`${link.kind}:${link.parentId}:${link.sourceId}`}><ContextLink to={path} state={{ returnLabel: customer.name }}>{sourceLabels[link.kind]} · {link.name} →</ContextLink></p> : null })}{!links.length && <p>Nenhuma atividade disponível.</p>}</>}</section> : <p>Nenhuma atividade disponível para o seu acesso.</p>}
  </>
}
