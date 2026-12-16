import type { PublicMenu } from './publicApi'
import { money } from './publicFormat'

export function MenuSection({ menu }: { menu: PublicMenu }) {
  if (menu.categories.length === 0) return <p className="pub-note">O cardápio será publicado em breve.</p>
  return <div className="pub-menu">
    {menu.categories.map(category => <section key={category.name} aria-labelledby={`pub-cat-${category.name}`} className="pub-menu-group">
      <h3 id={`pub-cat-${category.name}`}>{category.name}</h3>
      <ul>{category.items.map(item => <li key={item.name}><span>{item.name}</span><i aria-hidden="true" /><b>{money(item.price)}</b></li>)}</ul>
    </section>)}
  </div>
}
