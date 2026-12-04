import { PROJECTS } from '../projects.js';

// The projects as plain cards under the star map: readable at a glance,
// reachable by keyboard and screen readers, and present in the page's HTML.
// Hovering or focusing a card lights its star on the map.

const focusOnMap = (id) => window.dispatchEvent(new CustomEvent('project-focus', { detail: id }));

// Summary text with the project's headline result in bold.
export function ProjectSummary({ project }) {
  const { summary, highlight } = project;
  if (!highlight || !summary.includes(highlight)) return summary;
  const [before, after] = summary.split(highlight);
  return <>{before}<strong>{highlight}</strong>{after}</>;
}

export default function ProjectGrid({ onDemoClick }) {
  return (
    <ul className="project-grid" aria-label="Projects">
      {PROJECTS.map((p, i) => (
        <li key={p.id}>
          <article
            className="work work-card reveal"
            aria-labelledby={`work-${p.id}`}
            onMouseEnter={() => focusOnMap(p.id)}
            onMouseLeave={() => focusOnMap(null)}
            onFocus={() => focusOnMap(p.id)}
            onBlur={() => focusOnMap(null)}
          >
            <div className="work-card-top">
              <span className="lab num">project · {i + 1}</span>
              <span className="lab dim">{p.tagline}</span>
            </div>
            <h3 className="display md" id={`work-${p.id}`}>{p.heading}</h3>
            <p className="lab body"><ProjectSummary project={p} /></p>
            {p.facts.length > 0 && (
              <ul className="work-facts" aria-label="Highlights">
                {p.facts.map((f) => <li key={f}>{f}</li>)}
              </ul>
            )}
            <div className="stack" aria-label="Built with">
              {p.stack.map((t) => <span key={t} className="t lab">{t}</span>)}
            </div>
            {(p.site || p.repo || p.demo) && (
              <div className="work-actions">
                {p.site && (
                  <a className="work-link" href={p.site} target="_blank" rel="noopener noreferrer">
                    open site <span aria-hidden="true">↗</span>
                    <span className="sr-only"> (opens in a new tab)</span>
                  </a>
                )}
                {p.repo && (
                  <a className="work-link" href={p.repo} target="_blank" rel="noopener noreferrer">
                    view code <span aria-hidden="true">↗</span>
                    <span className="sr-only"> on GitHub (opens in a new tab)</span>
                  </a>
                )}
                {p.demo && (
                  <button type="button" className="try-pill" onClick={() => onDemoClick(p.demo.id)}>
                    <span className="try-pill-dot" aria-hidden="true" /> {p.demo.label}
                  </button>
                )}
              </div>
            )}
          </article>
        </li>
      ))}
    </ul>
  );
}
