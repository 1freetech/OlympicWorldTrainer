# Olympic World: Sprint Program

A 3D Olympic sprint career strategy game that runs in the browser. You pick a country, coach a group of
sprinters and hurdlers, and take them through 96 years of real-style seasons, from Los Angeles 2028 to the
2120 Games.

## Play

The game uses ES modules, so it needs to be served over http (browsers block 3D modules on pages opened from a file):

```
cd sprint-manager
python3 -m http.server 8000
```

Then open http://localhost:8000. Any static host works too (GitHub Pages, Netlify).

Controls: **Next week** trains for a week, **Play to next race** runs until your athletes race, **Sim season** and
**Sim to the next Games** fast-forward. Keyboard: `n` next week, `r` next race. Graphics quality is in Settings.

## What you do

- **Choose a country** from 45 sprint nations. Each has its own talent depth, funding, national championships
  (name and month), indoor nationals, and Olympic selection policy:
  - *Trials*: top three at the national trials with a qualifying mark (United States, Jamaica).
  - *Champion first*: the national champion with a mark goes, then the best ranked (most federations).
  - *Ranking*: best ranked athletes with a mark.
- **Plan training** for every athlete each week: focus (general preparation, strength and power, max speed,
  speed endurance, special endurance, hurdle technique, race sharpening, recovery) and load (off to very hard).
  An assistant coach can plan it for you.
- **Enter meets**: indoor tour, Diamond League (invitation only, roughly the world top 20), open meetings,
  national championships, continental championships, Commonwealth, Pan American and Asian Games, World Relays,
  World Indoors, World Championships and the Olympics.
- **Run the programme**: budget, federation funding that grows with medals, five staff areas (coaching,
  medical, sports science, scouting, facilities), scouting prospects every October, altitude and relay camps.
- **Athlete profiles**: height, weight, hometown, date of birth, lead leg, a personality trait (Workhorse,
  Principled, Win at all costs, Media star and others), health, sponsor value, an ability radar, a season-best
  chart, injury history, medals, and a 3D model of the athlete built from their height and weight.
- **Locker room**: set each athlete's ratings (six abilities, 100m race pattern, consistency, temperament, durability,
  peak age and personality) and height and weight (metric or imperial), and change their skin, face shape and features, eyes, beard, hair style and colour, and add a
  headband, sunglasses, arm sleeve, wristbands, tattoos, socks and spikes. Design a team kit (12 patterns, any colours,
  six cuts, a team name and an emblem), or give one athlete a kit of their own. Custom kits are worn at every meet except
  the Olympics, where everyone wears national colours.
- **Science franchise mode** (chosen at the start, or play clean sport): a research tree that unlocks over the
  decades (biomechanics and wearables in 2027, AI training planners in 2035, genomic talent ID in 2040, robotic
  overspeed training in 2048, regenerative therapy in 2062), or the dark route: anabolic programmes, blood
  boosting, race-day stimulants and, from 2045, gene editing. Programmes add speed but cost health. Out-of-competition
  and in-competition tests, an athlete passport, gene tests from 2055, sample retests for 10 years (mostly after
  each Olympics) and whistleblowers can catch you. A positive brings a 4-year ban (a second one is for life),
  annulled results and stripped medals reallocated to the next finishers; three cases end your coaching career.
  Principled athletes refuse. The programmes are game abstractions with generic names and no dosing.
- **Watch races in 3D**: a floodlit Olympic stadium or an indoor arena with a banked 200m oval, a crowd of up
  to 40,000, real track markings, hurdles at the correct spacing and heights, relays with baton changes, and a
  broadcast camera (lane introductions, on your marks, rail camera, slow-motion finish, winner's close-up). Athletes are
  full human models with their own build, face, skin, hair and national kit. Up close they blink, strain, pant and smile.
  Some outdoor meets are run in the rain on a wet track that mirrors the stadium (scenery only; it does not change results),
  and confetti falls for the winner of a final.

## Graphics settings

| Setting | What it adds |
| --- | --- |
| Low | Real athletes and crowd, no shadows or effects |
| Medium | Shadows, bloom, depth of field, colour grading (default on phones) |
| High | Ambient occlusion, motion blur, sharper shadows, 26,000 spectators |
| Ultra | Twice the pixel density, 4096px shadows, 40,000 spectators; needs a strong graphics card |

Resolution drops by itself when a device cannot keep up, and comes back when it can. The 3D assets are about 8 MB.

## The realism model

| Area | How it works | Source |
| --- | --- | --- |
| Records | World and Olympic records start at their real values (end of 2026); records can fall in the game. | World Athletics record lists |
| LA 2028 | Athletics 15 to 30 July; women's 100m opens the Games with all rounds on one day; repechage rounds; mixed 4x100m debut; entry standards (for example 9.93 and 10.96 for the 100m). | World Athletics LA28 schedule and qualification system |
| Hosts | Los Angeles 2028, Brisbane 2032, Beijing 2027 Worlds, Odisha 2028 and Astana 2030 World Indoors are real. Later hosts are drawn from cities that have bid or shown interest. | World Athletics, IOC |
| Age curve | Improvement through the late teens, a peak around 25 to 27 (later for women over 200m and 400m), then a decline that speeds up after 30. | Studies of elite sprinters' peak performance age |
| Training | Each focus develops specific abilities (acceleration, max velocity, speed endurance, 400m endurance, hurdle technique, start). Juniors respond most. Sharpness rises with speed work and races and falls in base blocks, so you peak by tapering. | Training periodisation practice |
| 100m | Every time is the sum of four sections (0-30, 30-60, 60-80, 80-100m). How long each takes, and how much each ability counts, is fitted to published mean splits of 69 men and 42 women's performances. Top speed comes between 50 and 80m. Results show splits and top speed, and the 3D race runs to the same curve. | Haugen et al. 2019 (Sports Medicine - Open 5:44, Table 1); reaction times and checks from Healy et al. 2022 (J Sport Health Sci 11); Bolt's splits from Mackala and Mero 2013 (J Human Kinetics 36) |
| Height | At the same 100m time, shorter sprinters are quicker to 30m and peak earlier; taller ones gain late. The size of this is half of what separated Usain Bolt from the trend in Berlin 2009, an estimate rather than a published figure. | Mackala and Mero 2013; Healy et al. 2022 (faster and slower elite men averaged 1.81 and 1.79m) |
| Body size | Changing an athlete's height or weight is one factor among many: it is worth about 1% of race time at most. Each event has a best size. Athletes start out matched to their own body, so an unchanged athlete gains or loses nothing. | Game model, based on typical elite builds by event |
| Injuries | Weekly risk rises with sudden load jumps (acute to chronic load ratio above 1.3 and 1.5), fatigue, age, low durability and a recent injury. Hamstring strains are the most common; Achilles ruptures are rare and career-threatening. | Sprint injury research |
| Races | Reaction times and false starts, legal wind up to +2.0 m/s, heats, repechage, semi-finals and finals with time qualifiers, easing off in early rounds, big-race temperament. | World Athletics rules |
| Depth | The world field of about 1,700 computer athletes is tuned so a season has roughly 30 men under 10.00 and 30 women under 11.00 in the 100m. | Recent world lists |

National records before 2027 are estimates based on each country's sprint depth, and are labelled that way in the game.

## Code

| File | What it does |
| --- | --- |
| `js/data.js` | Events, records, countries and their national championships, training focuses, staff, injuries, kits |
| `js/athlete.js` | Athlete creation, ability, age curve, weekly training, injuries, form |
| `js/calendar.js` | The season calendar for any year from 2027 to 2120 |
| `js/race.js` | Race simulation, rounds and relays |
| `js/world.js` | The computer-controlled world field, background meetings, world lists |
| `js/records.js` | World, Olympic and national records |
| `js/lab.js` | Science lab: research, doping programmes, testing, retests and sanctions |
| `js/game.js` | Game state, the weekly loop, selection, money, scouting, saving |
| `js/sprint.js` | The 100m: measured split data, section times and the speed curve |
| `js/wardrobe.js` | The locker room: looks, gear, kit designs, and which kit is worn at which meet |
| `js/scene3d.js` | The 3D stadium and indoor arena, rain and confetti (three.js) |
| `js/post.js` | The film pipeline: ambient occlusion, motion blur, depth of field, bloom, grading |
| `js/human.js` | The athletes: body shapes, faces and expressions, hair, skin and kit shading, and the sprint, hurdle and start movement |
| `js/race3d.js` | Race playback, relays and the broadcast camera |
| `tools/` | Scripts that rebuild `assets/` from MakeHuman's CC0 files; not needed to play |
| `js/app.js` | The game screens |
| `vendor/three` | three.js r188 (MIT licence) |

The simulation files are plain scripts with no build step, so they also run in Node:

```
node test/full-career.test.js
node test/science.test.js
node test/wardrobe.test.js
node test/sprint.test.js
```

The first test plays two complete 96-year careers and checks the Olympic results, record rates and save size. The second checks that research finishes and that doping is caught, banned and annulled. The third checks who wears which kit, and that old and new saves load. The fourth checks the 100m against published splits, and the ratings editor.
