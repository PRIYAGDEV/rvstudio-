import { useEffect, useRef, useState } from 'react';
import type { MenuDefinition } from './menuModel';

export function MenuBar({ menus }: { menus: MenuDefinition[] }) {
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const root = useRef<HTMLElement>(null);

  useEffect(() => {
    const close = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpenMenu(null);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpenMenu(null);
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', escape);
    };
  }, []);

  return (
    <nav className="menu-bar" ref={root} aria-label="Main menu">
      {menus.map((menu) => (
        <div className="menu-root" key={menu.id}>
          <button
            className={openMenu === menu.id ? 'menu-trigger active' : 'menu-trigger'}
            aria-expanded={openMenu === menu.id}
            onClick={() => setOpenMenu(openMenu === menu.id ? null : menu.id)}
            onMouseEnter={() => openMenu && setOpenMenu(menu.id)}
          >
            {menu.label}
          </button>
          {openMenu === menu.id && (
            <div className="menu-dropdown" role="menu">
              {menu.items.map((item) =>
                item.separator ? (
                  <div className="menu-separator" key={item.id} />
                ) : (
                  <button
                    role="menuitem"
                    key={item.id}
                    className="menu-item"
                    disabled={item.disabled}
                    title={item.unavailable ? `${item.label} is not implemented yet.` : item.label}
                    onClick={() => {
                      if (item.disabled || !item.action) return;
                      item.action();
                      setOpenMenu(null);
                    }}
                  >
                    <span className="menu-check">{item.checked ? '✓' : ''}</span>
                    <span>{item.label}</span>
                    {item.unavailable ? (
                      <span className="menu-unavailable">Not implemented</span>
                    ) : (
                      <span className="menu-shortcut">{item.shortcut}</span>
                    )}
                  </button>
                ),
              )}
            </div>
          )}
        </div>
      ))}
    </nav>
  );
}
