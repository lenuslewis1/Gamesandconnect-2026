import Layout from '@/components/layout/Layout';
import PageHeader from '@/components/layout/PageHeader';
import SEOHead from '@/components/seo/SEOHead';

const title = 'Roots Connect & Celebrate 2026';
const eventDetails = 'Wednesday, 9 December 2026 · The Conclave, Osu';

export default function RootsRegistration() {
  return (
    <Layout>
      <SEOHead
        title={title}
        description="Registration is closed for Roots Connect & Celebrate 2026."
        canonical="/key&roots"
        noindex
      />
      <PageHeader
        title={title}
        subtitle={eventDetails}
        className="gc-roots-hero"
        photo={{ src: '/assets/games-connect/roots-cover.webp', alt: 'A Games & Connect participant playing a red cup challenge' }}
      />
      <section className="gc-roots-registration" aria-labelledby="registration">
        <h2 id="registration">Registration is closed</h2>
        <p>Roots Connect &amp; Celebrate has ended. Thanks to everyone who joined us.</p>
        <p>Planning a team event? Games &amp; Connect can help.</p>
        <a className="gc-button" href="/hire-us/corporate/#request">Request a corporate proposal</a>
      </section>
    </Layout>
  );
}
