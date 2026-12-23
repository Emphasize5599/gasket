# Asking AI for mileage while towing: experiment

Owner: "experiment with asking brave ai for the gas mileage of different trucks when towing different load weights … maybe we
can use chatgpt as well." Done December 23, 2026. Nothing here is in the app.

## Recommendation

**Don't fill in a towing mpg from an AI answer.** Its number is a guess around two or three tests, it barely reacts to weight,
and once it was wrong by almost double, for the owner's own truck.

**It is useful for finding real tests.** Asked openly, Brave said "no published test at that weight" and then named the closest
ones with truck, trailer, speed and mpg. That could become an optional "See what others got" (last section).

## How it was asked

Ask Brave (`/ask`, the page `bravelookup.js` uses), in a normal browser on a PC, one question at a time.

- **Open:** "What highway mpg does a … get towing at … lb total weight, truck plus trailer? Give mpg, speed, trailer type and source."
- **Number:** "…, towing, … lb gross combined weight: expected steady highway fuel economy? One number in mpg first, then speed,
  trailer shape, and which real tests support it."

48 questions were planned. **Brave showed a human check after 31**, plus 2 trial questions before them. I stopped there and didn't
touch it. Not asked: most of the Isuzu NPR-HD box truck, the Ford F-650 box truck and the Freightliner semi.

## Answers

mpg. "65" and "70" are mph. The last column is `loadfuel.js` for a boxy camper 11 ft tall and 8 ft wide, at 65 / 70 mph.

| Truck | Total lb | Open | Number | loadfuel.js |
|---|---|---|---|---|
| 2024 Silverado 1500 2WD 3.0L Duramax | 9,000 | 11-12 at 70 | **23 at 65** | 12.9 / 11.6 |
| | 12,000 | 10-12; trial 10-13 | 14; trial 13 | 12.3 / 11.1 |
| | 15,000 | 11-14 | 14 at 65 | 11.8 / 10.7 |
| 2022 F-150 3.5L EcoBoost 4WD | 9,000 | 9-10 | 10 at 65 | 10.3 / 9.2 |
| | 12,000 | 10-11 at 65 | 10 | 9.8 / 8.9 |
| | 15,000 | 8-11 | 9 at 65 | 9.4 / 8.5 |
| 2023 Silverado 2500HD 6.6L Duramax | 15,000 | 9-11 | 10 | 10.0 / 9.0 |
| | 20,000 | 9-11 | 10 | 9.3 / 8.5 |
| | 25,000 | 9-10 | 9 | 8.7 / 8.0 |
| 2022 F-250 7.3L gas | 15,000 | 6-10 | 8.5 | 6.4 / 5.8 |
| | 20,000 | its working notes instead of an answer | 8 at 70 | 6.0 / 5.4 |
| | 25,000 | says the truck may not tow that | 7 at 70-75 | 5.6 / 5.1 |
| 2022 Ram 3500 dually Cummins | 20,000 | nearest test 9.4 | 9-10 | 8.2 / 7.5 |
| | 30,000 | 7-9 | 8 | 7.3 / 6.7 |
| | 38,000 | 6-8 at 65 | 8 | 6.6 / 6.2 |
| 2022 Isuzu NPR-HD diesel box truck | 9,000 | no figure | not asked | |

The `loadfuel.js` numbers start from: EPA 29 and 23 mpg highway for the two half-tons; 19.9 at 70 mph (TFL) for the 2500HD; 13.9 at
65 mph for the F-250, which is a *simulated Ram* gas V8, so that row is weak; 15.1 mpg on the dash for the dually. Empty weights are
typical values. With a low, open trailer it gives far more: 20.4 / 18.7 mpg for the Silverado 1500 at 9,000 lb.

## Judgement

| Question | Result |
|---|---|
| Does it repeat? | Mostly within 1-2 mpg between wordings. The exception is 11-12 against 23. |
| Does mpg fall with weight? | Barely. The single numbers go 10, 10, 9; 10, 10, 9; 8.5, 8, 7; 9-10, 8, 8. For the Silverado 1500 they go 23, 14, 14. |
| Does it match `loadfuel.js`? | Within about 1 mpg for the F-150 and 2500HD and, apart from the 23, 1-2 for the Silverado. 1-2 higher for the dually, about 2 higher for the F-250 (weak reference). |
| Does it match MILEAGE_VARIABLES.md? | Yes where it quotes the same tests: 12.0 mpg for the 2020 half-ton Chevrolet diesel, and 9.7 against 19.9 empty for the 2500. |
| Does it give speed and trailer? | Speed nearly always, 65-70 mph. Shape as general advice; the trailer behind its own number is often left open. |
| Real tests or guesses? | Diesels: real magazine or channel tests, reused at every weight. F-150: almost only owner forums. The number itself is always its own estimate. |

It agrees with itself mainly because it returns to the same few tests. For the 2500HD, one test at 16,000 lb was behind the answer at
all three weights.

### Mistakes seen

- **Weight mixed up.** It counted a 2500HD as 4,000 lb and an F-150 as "about 3,000 lb of truck". One answer called 17,000 lb the
  whole rig; the source says that is the fifth wheel alone.
- **Too sure.** The "one number" wording gets a firm figure where the open wording says none exists.
- The 23 mpg came from counting back from the empty truck's mileage. It called its own answer an interpolation.

### Sources checked

| Claim | Check |
|---|---|
| Pickup Truck Talk, 2023 Silverado 3.0 diesel, 6,000 lb trailer, just over 12,000 lb total: 15 mpg downhill, 13 into the wind | True. "2WD" isn't in the article, nor how it was measured. [1] |
| Ram 3500 Cummins: 7.51 mpg over 3,925 miles with a 16,500 lb fifth wheel; 9.4 at 65-70 mph with about 17,000 lb | Confirmed in a search result, not read in full. 9.4 is a trip-computer figure. [2] |
| 9.7 mpg (2500HD, 16,000 lb) and 12.0 (half-ton, 7,000 lb) at 70 mph | Already in MILEAGE_VARIABLES.md. |
| MotorTrend ZR2 diesel, 12.6 mpg over 2,627 towing miles | Not checked: the site isn't open to my search tool. |
| Cars.com, F-250 7.3L, 8.4 mpg with 12,500 lb | Not found. |

## ChatGPT

- **Its website can't be automated.** OpenAI's terms (effective January 1, 2026) forbid "Automatically or programmatically extract
  data or Output". So I asked it nothing. [3]
- **Without an account** a person can use it, including web search, one conversation at a time. [4]

| Way | Cost per question | Notes |
|---|---|---|
| You copy a prompt into ChatGPT and read the answer | free | Allowed. Gasket reads nothing back. |
| OpenAI API with your own key, web search on | about 1-3 cents | $10 per 1,000 searches plus tokens; $1 in / $5 out per million for gpt-6.1-terra. [5] |
| Brave Answers API with your own key | about 1-3 cents | $4 per 1,000 searches plus $5 per million tokens. Returns its sources. [6] |

The cents are my estimates: one search and a few thousand tokens each. The API answers weren't tested.

**Brave's website:** its general terms (May 11, 2023) don't mention automated questions, but forbid bypassing its access limits. [7]
The check came after 33 questions in about 50 minutes, so one question per vehicle and trailer is realistic; a table of weights isn't.

## If we build something

1. A button on the trailer page, "See what others got", only when asked. Never automatic.
2. One question, in the open wording, with the *trailer's* weight, height and shape as well as the total.
3. Show the tests it names, with links: truck, trailer, speed, mpg. Don't show the AI's own number.
4. The driver may pick a test as a starting point. It is saved as an estimate, with that test's speed and weight, so `loadfuel.js`
   adjusts from there.
5. The driver's own towing mpg always wins. An AI answer never replaces or changes it.
6. Refuse anything outside plain limits: more than the empty highway mpg, or more than 30% away from `loadfuel.js`, gets a warning.

For most drivers, entering their own mpg after one tank is better than any of this.

## Limits

- One evening, one PC, one location. Repeats were two wordings, not the same question again.
- The long answers were cut at about 1,000 characters when saved.
- No semi and almost no box truck data, which are the vehicles where the app knows least.

## Sources

1. https://pickuptrucktalk.com/2023/09/towing-2023-chevy-silverado-1500-3-0l-duramax-diesel/
2. https://pickuptrucktalk.com/2026/12/6-7l-cummins-real-world-mpg-what-ram-2500-and-3500-owners-get-empty-and-towing/
3. https://openai.com/policies/terms-of-use/
4. https://help.openai.com/en/articles/9237897-searching-the-web-with-chatgpt
5. https://developers.openai.com/api/docs/pricing
6. https://api-dashboard.search.brave.com/documentation/services/answers
7. https://brave.com/terms-of-use/
