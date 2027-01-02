import { Link } from 'react-router-dom';
import { nextTrip } from './next-trip';
import { useToDos } from './useToDos';

/** On Home, for the owner alone: the next trip and how much wants doing. Finance's part is on Today, which loads Finance. */
export function HomeToday() {
  const { rows, journal } = useToDos();
  const trip = journal && nextTrip(journal, new Date());
  const [first, ...others] = rows;
  const items = [
    trip && { label: trip.label, value: `${trip.title} · ${trip.line}`, to: trip.to },
    first && (others.length === 0 ? { label: first.detail, value: first.title, to: first.to } : { label: 'To do', value: `${rows.length} things outside Finance`, to: '/today' }),
  ].filter((item) => !!item);
  if (items.length === 0) return null;
  return (
    <section aria-label="Today">
      <div className="home-section-header">
        <span className="home-section-eyebrow">Today, for you</span>
      </div>
      <ul role="list" className="lately-row surface-card">
        {[...items, { label: 'The whole day', value: 'Open Today', to: '/today' }].map((item) => (
          <li key={item.label}>
            <Link to={item.to} data-section={item.to.split(/[/?]/)[1]} className="lately-item">
              <span className="lately-label">{item.label}</span>
              <span className="lately-value">{item.value}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
