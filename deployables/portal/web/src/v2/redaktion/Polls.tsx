/* Redaktion: polls (design-drafts/polls.js, redaktion.js). The section lists every published poll. Results,
   actions and the editor follow in the polls port. */
import { SectionTitle } from '../chrome/SectionTitle';
import { ballots, useCategories } from '../data';

export function PollsSection() {
  const cats = useCategories();
  const polls = ballots(cats.data ?? []).filter((c) => c.status !== 'draft');
  return (
    <section className="sec">
      <div className="sec-head">
        <SectionTitle>Umfragen</SectionTitle>
      </div>
      <div className="ig">
        {polls.map((p) => (
          <div className="irow prow" key={p.id}>
            <span className="p-main">
              <span className="p-title">{p.name}</span>
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}
