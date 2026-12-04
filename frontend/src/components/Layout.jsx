import { useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { MENU, ROLE_LABELS } from '../constants.js';
import Icon, { Logo } from './Icon.jsx';

const TITLES = {
  '/': ['Overview', 'Dashboard'],
  '/leads': ['Admissions', 'Leads'],
  '/admission': ['Admissions', 'New admission'],
  '/students': ['Students', 'Students'],
  '/fees': ['Finance', 'Fees'],
  '/admission-fees': ['Finance', 'Admission fees'],
  '/my-fees': ['Student portal', 'My fees'],
  '/my-attendance': ['My portal', 'My attendance'],
  '/my-progress': ['Student portal', 'My progress'],
  '/my-slips': ['My portal', 'My salary slips'],
  '/student-attendance': ['Students', 'Student attendance'],
  '/progress': ['Students', 'Progress reports'],
  '/course-plan': ['Students', 'Course plan'],
  '/staff-attendance': ['Staff', 'Staff attendance'],
  '/salaries': ['Staff', 'Salaries'],
  '/eod': ['Overview', 'EOD reports'],
  '/my-eod': ['Overview', 'My EOD report'],
  '/expenses': ['Finance', 'Expenses'],
  '/income': ['Finance', 'Income sheet'],
  '/expense-sheet': ['Finance', 'Expense sheet'],
  '/courses': ['Courses', 'Courses'],
  '/machines': ['Attendance', 'Machines and scans'],
  '/users': ['Admin', 'Users'],
  '/settings': ['Admin', 'Settings'],
  '/audit': ['Admin', 'Activity log'],
  '/change-password': ['Account', 'Change password'],
};

export default function Layout({ campuses }) {
  const { user, logout } = useAuth();
  const loc = useLocation();
  const [open, setOpen] = useState(false);
  const [menu, setMenu] = useState(false);
  const key = Object.keys(TITLES).find((k) => loc.pathname === k || (k !== '/' && loc.pathname.startsWith(`${k}/`))) || '/';
  let [crumb, title] = TITLES[key];
  if (/^\/leads\/./.test(loc.pathname)) title = 'Lead';
  if (/^\/students\/./.test(loc.pathname)) title = 'Student';
  if (/^\/eod\/./.test(loc.pathname)) title = 'EOD report';
  if (/^\/staff-attendance\/./.test(loc.pathname) && new URLSearchParams(loc.search).get('back') === 'salaries') [crumb, title] = ['Staff', 'Salary detail'];
  if (user.role === 'student' && key === '/') [crumb, title] = ['Student portal', 'My profile'];
  const initials = user.name
    .split(' ')
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
  const campusName = user.campus ? `${campuses.find((c) => c.code === user.campus)?.name || user.campus} campus` : 'All campuses';

  return (
    <div className="app">
      <aside className={`side${open ? ' open' : ''}`}>
        <div className="brand">
          <Logo />
          <div>
            <b>AR Aerospace</b>
            <span>Institute CRM</span>
          </div>
          <button className="menu-x" type="button" aria-label="Close menu" onClick={() => setOpen(false)}>
            ×
          </button>
        </div>
        <nav aria-label="Main">
          {MENU.map((g) => {
            const items = g.items.filter((i) => i.roles.includes(user.role));
            if (!items.length) return null;
            return (
              <div key={g.group}>
                <div className="grpl">{g.group}</div>
                {items.map((i) => (
                  <NavLink key={i.to} to={i.to} end={i.to === '/'} className={({ isActive }) => `nav${isActive ? ' on' : ''}`} onClick={() => setOpen(false)}>
                    <Icon name={i.icon} />
                    {i.label}
                  </NavLink>
                ))}
              </div>
            );
          })}
        </nav>
        <div className="side-foot">v1.0</div>
      </aside>
      {open && <div className="scrim" onClick={() => setOpen(false)} />}
      <div className="main">
        <header className="top">
          <button className="menu-btn" type="button" aria-label="Open menu" onClick={() => setOpen(true)}>
            <span />
            <span />
            <span />
          </button>
          <div className="ttl">
            <span className="crumb">AR Aerospace / {crumb}</span>
            <h1>{title}</h1>
          </div>
          <span className="sp" />
          <span className="camp">{campusName}</span>
          <div className={`who${menu ? ' open' : ''}`}>
            <button className="who-b" type="button" aria-expanded={menu} aria-haspopup="menu" onClick={() => setMenu((m) => !m)}>
              <span className="av">{initials}</span>
              <span className="who-t">
                <b>{user.name}</b>
                <span>{ROLE_LABELS[user.role]}</span>
              </span>
            </button>
            <div className="who-menu" role="menu" onClick={() => setMenu(false)}>
              <NavLink to="/change-password" className="btn g s">
                <Icon name="key" size={14} /> Change password
              </NavLink>
              <button className="btn g s" type="button" onClick={() => logout('You have logged out.')}>
                <Icon name="out" size={14} /> Log out
              </button>
            </div>
          </div>
        </header>
        <main className="page">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
