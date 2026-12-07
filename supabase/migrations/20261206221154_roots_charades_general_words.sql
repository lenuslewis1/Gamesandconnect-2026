-- Add the organiser's ordered word deck alongside the two industry decks.
with words as (
  select title, 'General words · ' || lpad(position::text, 2, '0') as details
  from unnest(string_to_array($words$cry
old
pay
big
lice
honk
dark
bowl
kiss
honk
knot
book
cape
dive
worm
snow
hide
towel
crumb
queen
alarm
party
windy
apple
grass
beach
clown
chain
blink
tennis
magnet
prayer
hammer
dragon
tickle
church
island
hungry
kitten
whisper
curtain
rainbow
trumpet
rowboat
curtain
goggles
unicycle
airplane
mosquito
mountain
scissors
envelope
hairdryer
card game
fireworks
back pain
nightmare
sunbathing
drumsticks
flashlight
rocking chair
skipping rope
flying carpet
remote control
Christmas tree
microwave oven
brush your teeth$words$, E'\n')) with ordinality as deck(title, position)
), added as (
  insert into event_ops.items(event_id,kind,title,details)
  select 'roots-2026','charades',words.title,words.details from words
  where not exists (
    select 1 from event_ops.items card
    where card.event_id = 'roots-2026' and card.kind = 'charades' and card.details = words.details
  )
  returning id
)
update public.event_ops_updates set version = version + 1
where event_id = 'roots-2026' and exists (select 1 from added);
