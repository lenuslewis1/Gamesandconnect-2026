-- Replace the unused outline examples with the organiser's final prompt bank.
do $$
declare
  bank constant jsonb := $bank$[
  {
    "title": "Carrying luggage",
    "details": "Hospitality · Easy"
  },
  {
    "title": "Cooking",
    "details": "Hospitality · Easy"
  },
  {
    "title": "Washing dishes",
    "details": "Hospitality · Easy"
  },
  {
    "title": "Making a bed",
    "details": "Hospitality · Easy"
  },
  {
    "title": "Sweeping the floor",
    "details": "Hospitality · Easy"
  },
  {
    "title": "Serving food",
    "details": "Hospitality · Easy"
  },
  {
    "title": "Pouring water",
    "details": "Hospitality · Easy"
  },
  {
    "title": "Ironing clothes",
    "details": "Hospitality · Easy"
  },
  {
    "title": "Eating breakfast",
    "details": "Hospitality · Easy"
  },
  {
    "title": "Opening a bottle",
    "details": "Hospitality · Easy"
  },
  {
    "title": "Welcoming a VIP guest",
    "details": "Hospitality · Intermediate"
  },
  {
    "title": "Taking a food order",
    "details": "Hospitality · Intermediate"
  },
  {
    "title": "Preparing a cocktail",
    "details": "Hospitality · Intermediate"
  },
  {
    "title": "Setting a restaurant table",
    "details": "Hospitality · Intermediate"
  },
  {
    "title": "Making a reservation",
    "details": "Hospitality · Intermediate"
  },
  {
    "title": "Delivering room service",
    "details": "Hospitality · Intermediate"
  },
  {
    "title": "Cleaning a hotel room",
    "details": "Hospitality · Intermediate"
  },
  {
    "title": "Checking in a guest",
    "details": "Hospitality · Intermediate"
  },
  {
    "title": "Carrying a food tray",
    "details": "Hospitality · Intermediate"
  },
  {
    "title": "Preparing a buffet",
    "details": "Hospitality · Intermediate"
  },
  {
    "title": "Handling an angry customer",
    "details": "Hospitality · Challenging"
  },
  {
    "title": "Managing an overbooked hotel",
    "details": "Hospitality · Challenging"
  },
  {
    "title": "Conducting a room inspection",
    "details": "Hospitality · Challenging"
  },
  {
    "title": "Organising a banquet",
    "details": "Hospitality · Challenging"
  },
  {
    "title": "Dealing with a food complaint",
    "details": "Hospitality · Challenging"
  },
  {
    "title": "Training a new waiter",
    "details": "Hospitality · Challenging"
  },
  {
    "title": "Handling a power outage",
    "details": "Hospitality · Challenging"
  },
  {
    "title": "Managing a hotel emergency",
    "details": "Hospitality · Challenging"
  },
  {
    "title": "Serving a celebrity guest",
    "details": "Hospitality · Challenging"
  },
  {
    "title": "Organising a surprise birthday party",
    "details": "Hospitality · Challenging"
  },
  {
    "title": "Drawing a house",
    "details": "Architecture · Easy"
  },
  {
    "title": "Using a ruler",
    "details": "Architecture · Easy"
  },
  {
    "title": "Drawing a circle",
    "details": "Architecture · Easy"
  },
  {
    "title": "Using a computer",
    "details": "Architecture · Easy"
  },
  {
    "title": "Taking measurements",
    "details": "Architecture · Easy"
  },
  {
    "title": "Drawing a door",
    "details": "Architecture · Easy"
  },
  {
    "title": "Drawing a window",
    "details": "Architecture · Easy"
  },
  {
    "title": "Taking photographs",
    "details": "Architecture · Easy"
  },
  {
    "title": "Using a pencil",
    "details": "Architecture · Easy"
  },
  {
    "title": "Drawing a roof",
    "details": "Architecture · Easy"
  },
  {
    "title": "Reading a blueprint",
    "details": "Architecture · Intermediate"
  },
  {
    "title": "Designing a kitchen",
    "details": "Architecture · Intermediate"
  },
  {
    "title": "Creating a floor plan",
    "details": "Architecture · Intermediate"
  },
  {
    "title": "Designing a staircase",
    "details": "Architecture · Intermediate"
  },
  {
    "title": "Making a building model",
    "details": "Architecture · Intermediate"
  },
  {
    "title": "Sketching a building",
    "details": "Architecture · Intermediate"
  },
  {
    "title": "Choosing paint colours",
    "details": "Architecture · Intermediate"
  },
  {
    "title": "Measuring a room",
    "details": "Architecture · Intermediate"
  },
  {
    "title": "Designing an office",
    "details": "Architecture · Intermediate"
  },
  {
    "title": "Arranging furniture",
    "details": "Architecture · Intermediate"
  },
  {
    "title": "Presenting a design to a client",
    "details": "Architecture · Challenging"
  },
  {
    "title": "Changing a building design",
    "details": "Architecture · Challenging"
  },
  {
    "title": "Conducting a site assessment",
    "details": "Architecture · Challenging"
  },
  {
    "title": "Designing a skyscraper",
    "details": "Architecture · Challenging"
  },
  {
    "title": "Resolving a design error",
    "details": "Architecture · Challenging"
  },
  {
    "title": "Designing a shopping mall",
    "details": "Architecture · Challenging"
  },
  {
    "title": "Explaining a building concept",
    "details": "Architecture · Challenging"
  },
  {
    "title": "Designing an eco-friendly house",
    "details": "Architecture · Challenging"
  },
  {
    "title": "Reviewing a contractor's work",
    "details": "Architecture · Challenging"
  },
  {
    "title": "Negotiating with a difficult client",
    "details": "Architecture · Challenging"
  }
]$bank$;
begin
  perform 1 from event_ops.events where id = 'roots-2026' for update;
  if not found then
    raise exception 'The Roots event is missing.';
  end if;

  -- Reuse these original cards only while they still have their seeded category and are unused.
  update event_ops.items card
  set title = prompt.title, details = prompt.details
  from (values
    ('Handling a customer complaint', 'Handling an angry customer'),
    ('Hotel check-in', 'Checking in a guest'),
    ('Housekeeping', 'Cleaning a hotel room'),
    ('Installing a window', 'Drawing a window'),
    ('Laying bricks', 'Making a building model'),
    ('Mixing concrete', 'Designing a staircase'),
    ('Operating a crane', 'Designing a skyscraper'),
    ('Presenting a building design', 'Presenting a design to a client'),
    ('Room service', 'Delivering room service'),
    ('Serving a VIP guest', 'Welcoming a VIP guest'),
    ('Site inspection', 'Conducting a site assessment')
  ) updated(previous_title, next_title)
  join jsonb_to_recordset(bank) as prompt(title text, details text) on prompt.title = updated.next_title
  where card.event_id = 'roots-2026' and card.kind = 'charades'
    and card.title = updated.previous_title and card.details in ('Hospitality','Architecture & Construction')
    and card.owner is null and not card.done;

  update event_ops.items card
  set details = prompt.details
  from jsonb_to_recordset(bank) as prompt(title text, details text)
  where card.event_id = 'roots-2026' and card.kind = 'charades' and card.title = prompt.title
    and card.details in ('Hospitality','Architecture & Construction') and card.owner is null and not card.done;

  insert into event_ops.items(event_id,kind,title,details)
  select 'roots-2026','charades',prompt.title,prompt.details
  from jsonb_to_recordset(bank) as prompt(title text, details text)
  where not exists (
    select 1 from event_ops.items card
    where card.event_id = 'roots-2026' and card.kind = 'charades' and card.title = prompt.title
  );

  if exists (
    select title, details from event_ops.items where event_id = 'roots-2026' and kind = 'charades'
    except all select title, details from jsonb_to_recordset(bank) as prompt(title text, details text)
  ) or (select count(*) from event_ops.items where event_id = 'roots-2026' and kind = 'charades') <> 60 then
    raise exception 'Existing Charades cards have changed. Review them before replacing the prompt bank.';
  end if;

  update public.event_ops_updates set version = version + 1 where event_id = 'roots-2026';
end;
$$;
