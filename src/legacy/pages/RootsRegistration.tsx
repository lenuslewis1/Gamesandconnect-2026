import { useEffect, useRef, useState, type FormEvent } from 'react';
import Layout from '@/components/layout/Layout';
import PageHeader from '@/components/layout/PageHeader';
import SEOHead from '@/components/seo/SEOHead';
import { Input } from '@/components/ui/input';
import { supabase } from '@/lib/supabase';
import { GameRuleCopy } from '../../event-control/GameRuleCopy';
import { rootsGameRules } from '../../event-control/rootsGameRules';

const title = 'Roots Connect & Celebrate 2026';
const eventDetails = 'Wednesday, 9 December 2026 · The Conclave, Osu';

const nonBlank = String.raw`.*\S.*`;
const organisations = ['Key Architectural', 'Roots Hospitality International', 'Other / Invited Guest'];
const sexOptions = ['Male', 'Female'];
const games = [
  'Giant Jenga',
  'Limbo',
  'Industry Charades',
  'Kahoot Live Quiz',
  'Corporate Fitness Challenge',
  'Tug of War',
  'Left & Right Reaction Challenge',
  'Happy to participate in any game',
];
const activityTypes = [
  'Active and physical games',
  'Strategy and mental challenges',
  'Creative and entertainment activities',
  'A mixture of everything',
  'Light activities and team support',
];

interface RegistrationSelectProps {
  name: string;
  label: string;
  options: string[];
  required?: boolean;
}

function RegistrationSelect({ name, label, options, required = false }: RegistrationSelectProps) {
  const id = `roots-${name}`;

  return (
    <div>
      <label htmlFor={id}>{label}</label>
      <select id={id} name={name} defaultValue="" required={required}>
        <option value="" disabled={required}>{required ? 'Select an option' : 'Select an option (optional)'}</option>
        {options.map(option => <option key={option}>{option}</option>)}
      </select>
    </div>
  );
}

export default function RootsRegistration() {
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const confirmation = useRef<HTMLDivElement>(null);
  const inFlight = useRef(false);
  const submission = useRef<{ id: string; payload: string } | null>(null);

  useEffect(() => {
    if (status === 'saved') confirmation.current?.focus();
  }, [status]);

  async function submitRegistration(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current || status === 'saved') return;

    const data = new FormData(event.currentTarget);
    const field = (name: string) => String(data.get(name) ?? '').trim() || null;
    const registration = {
      full_name: field('full-name'),
      organisation: field('organisation'),
      department: field('department'),
      sex: field('gender'),
      phone: field('phone'),
      email: field('email'),
      game_preferences: data.getAll('game-preferences').map(String),
      activity_type: field('activity-type'),
      accessibility: field('accessibility'),
      attendance: field('attendance'),
      attendee_type: field('attendee-type'),
      games_availability: field('games-availability'),
      mixed_team: field('mixed-team'),
      acknowledged: data.get('acknowledgement') === 'Acknowledged',
    };
    const payload = JSON.stringify(registration);
    if (submission.current?.payload !== payload) submission.current = { id: crypto.randomUUID(), payload };

    inFlight.current = true;
    setStatus('saving');
    try {
      const { error } = await supabase.from('key_roots_registrations')
        .insert({ id: submission.current.id, ...registration })
        .abortSignal(AbortSignal.timeout(20_000));
      // A retry after a lost response may find this same registration already saved.
      if (error && error.code !== '23505') throw error;
      setStatus('saved');
    } catch {
      setStatus('error');
    } finally {
      inFlight.current = false;
    }
  }

  return (
    <Layout>
      <SEOHead
        title={title}
        description={`Confirm your attendance for ${title}. ${eventDetails}.`}
        canonical="/key&roots"
        noindex
      />
      <PageHeader
        title={title}
        subtitle={eventDetails}
        className="gc-roots-hero"
        photo={{ src: '/assets/games-connect/roots-cover.webp', alt: 'A Games & Connect participant playing a red cup challenge' }}
      />
      <section className="gc-roots-registration" aria-label="Roots Connect registration">
        <p>
          Register to confirm your attendance and help us organise the teams for games night. We’ll use your organisation and department to create <strong>10 balanced teams</strong> that bring colleagues from Key Architectural and Roots Hospitality International together across departments.
        </p>
        <p>
          Games &amp; Connect will assign teams ahead of the event. Please select your organisation and enter your department when registering, and submit one registration per person.
        </p>
        <a className="gc-button" href="#registration">Register for Roots Connect</a>
      </section>
      <section className="gc-roots-form gc-roots-rules" aria-labelledby="game-rules">
        <h2 id="game-rules">Game Rules &amp; Scoring</h2>
        {rootsGameRules.map(rules => (
          <details key={rules.id}>
            <summary>{rules.name}</summary>
            <GameRuleCopy rules={rules} />
          </details>
        ))}
      </section>
      <section className="gc-roots-form" aria-labelledby="registration">
        <h2 id="registration" tabIndex={-1}>{title} – Participant Registration</h2>
        <div ref={confirmation} role="status" tabIndex={-1}>
          {status === 'saved' && <p>Thank you. We’ve recorded your response.</p>}
        </div>
        {status !== 'saved' && (
          <>
            <p>Join us for an exciting evening of team challenges, friendly competition, entertainment and celebration with Key Architectural and Roots Hospitality International.</p>
            <p>Complete this registration form to help us organise teams and prepare an enjoyable experience for everyone.</p>
            <p className="gc-roots-form-event"><time dateTime="2026-12-09">Wednesday, 9 December 2026</time> · The Conclave, Osu<br />Organised by Games &amp; Connect</p>
            <form method="post" onSubmit={submitRegistration}>
              <fieldset disabled={status === 'saving'} aria-label="Participant registration" className="gc-roots-form-fields">
                <fieldset className="gc-roots-form-section">
                  <legend>Personal information</legend>
                  <div>
                    <label htmlFor="roots-full-name">Full name</label>
                    <Input id="roots-full-name" name="full-name" autoComplete="name" maxLength={150} pattern={nonBlank} required />
                  </div>
                  <RegistrationSelect name="organisation" label="Organisation" options={organisations} required />
                  <div>
                    <label htmlFor="roots-department">Department / Unit</label>
                    <Input id="roots-department" name="department" maxLength={150} pattern={nonBlank} required />
                  </div>
                  <fieldset className="gc-roots-question">
                    <legend>Sex <span>(optional)</span></legend>
                    <div className="gc-roots-choices">
                      {sexOptions.map(option => (
                        <label key={option}><input type="radio" name="gender" value={option} /> {option}</label>
                      ))}
                    </div>
                  </fieldset>
                  <div>
                    <label htmlFor="roots-phone">Phone / WhatsApp number <span>(optional)</span></label>
                    <Input id="roots-phone" name="phone" type="tel" autoComplete="tel" maxLength={40} />
                  </div>
                  <div>
                    <label htmlFor="roots-email">Email address <span>(optional)</span></label>
                    <Input id="roots-email" name="email" type="email" autoComplete="email" maxLength={254} />
                  </div>
                </fieldset>

                <fieldset className="gc-roots-form-section">
                  <legend>Games and participation preferences</legend>
                  <p>The following questions will help us organise balanced teams and identify suitable representatives for each game.</p>
                  <fieldset className="gc-roots-question" aria-describedby="roots-game-hint">
                    <legend>Which games would you be interested in participating in?</legend>
                    <p id="roots-game-hint">Select all that apply. This question is optional.</p>
                    <div className="gc-roots-choices">
                      {games.map(game => (
                        <label key={game}><input type="checkbox" name="game-preferences" value={game} /> {game}</label>
                      ))}
                    </div>
                  </fieldset>
                  <RegistrationSelect name="activity-type" label="What type of activities are you most comfortable with?" options={activityTypes} />
                  <div>
                    <label htmlFor="roots-accessibility">Is there anything we should consider to make your participation comfortable and accessible? <span>(optional)</span></label>
                    <textarea id="roots-accessibility" name="accessibility" rows={3} maxLength={1000} />
                  </div>
                  <p>Game preferences will guide team allocation but do not guarantee participation in a particular game.</p>
                </fieldset>

                <fieldset className="gc-roots-form-section">
                  <legend>Attendance confirmation</legend>
                  <RegistrationSelect name="attendance" label="Will you be attending the event?" options={['Yes', 'No', 'Yet to confirm']} required />
                  <RegistrationSelect name="attendee-type" label="Are you attending as an employee or invited guest?" options={['Employee', 'Invited guest']} />
                  <RegistrationSelect name="games-availability" label="Will you be available for the 6:00–9:00 PM games session?" options={['Yes', 'Partially', 'Not sure']} />
                  <RegistrationSelect name="mixed-team" label="Are you willing to be assigned to a mixed-company team?" options={['Yes', 'No preference', 'Prefer not to']} />
                </fieldset>

                <fieldset className="gc-roots-form-section">
                  <legend>Registration acknowledgement</legend>
                  <div className="gc-roots-choices">
                    <label>
                      <input type="checkbox" name="acknowledgement" value="Acknowledged" required />
                      I understand that the information provided will be used by Games &amp; Connect and the event organisers for attendance management, team allocation and event coordination. Participation in physical activities is voluntary.
                    </label>
                  </div>
                </fieldset>

                <button className="gc-button" type="submit">
                  {status === 'saving' ? 'Submitting…' : 'Submit registration'}
                </button>
              </fieldset>
              {status === 'error' && <p role="alert">We couldn’t save your response. Please try again.</p>}
            </form>
          </>
        )}
      </section>
    </Layout>
  );
}
