import { useState, type FormEvent } from 'react';
import Layout from '@/components/layout/Layout';
import PageHeader from '@/components/layout/PageHeader';
import SEOHead from '@/components/seo/SEOHead';
import { supabase } from '@/lib/supabase';

const title = 'Robert & Sons Staff Day';
const cutoff = Date.parse('2027-01-08T00:00:00Z');

export default function StaffDayRegistration() {
  const [state, setState] = useState(Date.now() >= cutoff ? 'closed' : 'ready');
  const [error, setError] = useState('');
  async function register(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (state !== 'ready') return;
    const fields = new FormData(event.currentTarget);
    setState('saving');
    setError('');
    try {
      const { data, error } = await supabase.rpc('register_robert_sons_2027', {
        p_name: String(fields.get('name')), p_department: String(fields.get('department')),
      }).abortSignal(AbortSignal.timeout(15000));
      if (error) throw error;
      if (data === 'registered' || data === 'closed') return setState(data);
      if (data !== 'invalid') throw new Error();
      setError('Enter your full name starting with a letter and your department starting with a letter or number.');
    } catch {
      setError('We couldn’t confirm your registration. Check your connection and try again with the same details.');
    }
    setState('ready');
  }
  return <Layout>
    <SEOHead title={title} canonical="/robert-and-sons" description="Staff registration for 8 January 2027 at Central Hotel, Ridge." noindex />
    <PageHeader title={title} subtitle="Friday, 8 January 2027 · Central Hotel, Ridge" className="gc-roots-hero"
      photo={{src:'/assets/games-connect/roots-cover.webp',alt:'A participant playing a cup game'}} />
    <section className="mx-auto max-w-xl px-6 py-10 text-[#0F3D2E]" aria-live="polite">
      <h2 className="font-serif text-4xl mb-4">{state === 'registered' ? 'You’re on the guest list' : state === 'closed' ? 'Advance registration has closed' : 'Register for staff games'}</h2>
      {state === 'registered' ? <p>We’ll assign your team before the games. Join us after the staff meeting at Central Hotel, Ridge.</p>
      : state === 'closed' ? <p>Please speak to the Games & Connect team at check-in.</p>
      : <form onSubmit={register} className="grid gap-5">
        <p>Games begin after the staff meeting. Register by 7 January so we can use your name and department to organise teams and check you in.</p>
        <label className="grid gap-2 font-medium">Full name
          <input className="rounded-xl border border-[#607568] bg-white p-3 text-base" name="name" autoComplete="name" required minLength={2} maxLength={100} />
        </label>
        <label className="grid gap-2 font-medium">Department or branch
          <input className="rounded-xl border border-[#607568] bg-white p-3 text-base" name="department" required maxLength={100} />
        </label>
        {error && <p role="alert" className="text-red-800">{error}</p>}
        <button type="submit" disabled={state==='saving'} className="rounded-full bg-[#0F3D2E] text-white p-4 font-semibold disabled:opacity-70">{state==='saving'?'Registering…':'Register for Staff Day'}</button>
      </form>}
    </section>
  </Layout>;
}
