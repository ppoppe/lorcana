# Tier 1 oracle lookup (PLAN 1.6) — verified against lorcana-oracle

Symbols: ¤ strength, ⛉ willpower, ◊ lore, ⬡ ink. Stats = cost, str/will/lore. "set" = oracle set with the printing.

## Source notes
Most rows come from lorcana-oracle. Five cards were missing from its set 12 preview and were read from the official card gallery (cards.disneylorcana.com): Julieta Madrigal - Caring Baker, The Queen - Evil Ruler, Buzz Lightyear - Space Ranger, Mr. Incredible - Bob Parr, Mickey Mouse - Experienced Traveler.

## A. Ready now: vanilla or already-supported keywords (14)
| Card | Ink | Stats | Classifications | Text | Set |
|---|---|---|---|---|---|
| Peter Pan - Searching Far and Wide | Emerald | 3, 3/3/2 | Dreamborn Hero | — | 12 |
| Happy - Joyful Adventurer | Amethyst | 2, 3/3/1 | Storyborn Ally SevenDwarfs | — | 12 |
| Winnie the Pooh - Hunny Wizard | Amethyst | 5, 5/5/2 | Dreamborn Hero Sorcerer (+Hunny in set 9) | — | 2, 9 |
| Negaduck - Evil Doppelganger | Ruby | 2, 4/2/1 | Storyborn Super Villain | — | 11 |
| Hamish, Hubert & Harris - Troublemaking Triplets | Emerald | 3, 3/3/1 | Storyborn Ally Prince | Evasive | 12 |
| Tod - Nimble Fox | Emerald | 5, 5/4/2 | Storyborn Hero | Evasive | 12 |
| Frozone - Super Slick | Amethyst | 2, 2/2/1 | Storyborn Super Hero | Evasive | 12 |
| Merida - Defiant Daughter | Emerald | 2, 2/3/1 | Storyborn Hero Princess | Ward | 12 |
| Agustin Madrigal - Exceptionally Kind | Amber | 4, 3/6/1 | Dreamborn Mentor Madrigal | Support | 12 |
| Dash Parr - Super Speedy | Ruby | 5, 6/5/1 | Storyborn Super Hero | Rush | 12 |
| Elinor - Bespelled Queen | Amethyst | 4, 3/4/2 | Storyborn Queen | Challenger +2 | 12 |
| Rabbit - Fed Up | Amethyst | 3, 1/4/2 | Storyborn Ally | Challenger +3 | 11 |
| Buzz Lightyear - Space Ranger | Emerald | 2, 3/3/1 | Storyborn Hero Toy Captain | — | 12 |
| Mr. Incredible - Bob Parr | Ruby | 1, 2/2/1 | Storyborn Super Hero | — | 12 |

## B. Need new engine features (18)
| Card | Ink | Stats | Classifications | Text | Needs |
|---|---|---|---|---|---|
| LeFou - Instigator (set 1/9) | Ruby | 2, 2/2/1 | Dreamborn Ally | On play: ready chosen character; they can't quest this turn | ready + "can't quest this turn" flag |
| Goofy - Marley's Clumsy Spirit (11) | Ruby | 5, 5/5/2 | Storyborn Ally Ghost | Same as LeFou | same |
| Daisy Duck - Trendy Traveler (12) | Ruby | 3, 3/3/1 | Dreamborn Ally | Quests, if you played a character this turn: may ready another chosen character; they can't quest this turn | played-this-turn tracking, optional choice, ready+can't quest |
| Pluto - Vigilant Traveler (12) | Amber | 2, 1/4/1 | Dreamborn Ally | Quests, if you played another character this turn: chosen opposing character gets -1 ¤ until start of your next turn | played-this-turn, duration-based stat mods |
| Donald Duck - Distracted Traveler (12) | Emerald | 5, 3/6/2 | Dreamborn Ally | Quests, if you played another character this turn: each opponent chooses and discards a card | played-this-turn, opponent discard choice |
| Mirage - Super Recruiter (12) | Amethyst | 4, 3/3/1 | Storyborn Ally | On play, if you have a Super or Hero in play: may draw | conditional + optional ("may") choice |
| Chip - Team Player (12) | Amber | 6, 2/7/2 | Dreamborn Hero | On play, if another character with ⛉ 4+ in play: may draw | same + willpower condition |
| Sneezy - Startlingly Loud (12) | Amethyst | 3, 3/4/1 | Storyborn Ally SevenDwarfs | On play: chosen character gets +1 ◊ this turn | temporary lore bonus |
| Sleepy - Deep Sleeper (12) | Amethyst | 1, 1/2/1 | Storyborn Ally SevenDwarfs | When banished, if Seven Dwarfs or Princess in play: may draw | OnBanished trigger + condition |
| Will o' the Wisp - Forest Spirit (12) | Amethyst | 1, 0/3/1 | Storyborn | When banished in a challenge: may return to hand | OnBanished "in challenge" |
| Bo Peep - Caring Shepherd (12) | Amber | 3, 2/3/2 | Storyborn Ally Toy | Your characters named Woody gain Bodyguard | static grant |
| Bullseye - Loyal Horse (12) | Amber | 3, 4/3/1 | Storyborn Ally Toy | If you have Woody or Jessie in play, pay 1 less | static cost reduction |
| RC - Remote-Controlled Car (12) | Emerald | 1, 3/2/2 | Storyborn Ally Toy Racer | Can't quest or challenge unless you pay 1 ⬡ each time | extra cost on quest/challenge |
| Lord MacGuffin - Clever Swordsman (12) | Emerald | 5, 6/4/2 | Storyborn Ally | May enter play exerted to deal 3 damage to chosen damaged character | enter-exerted option + conditional effect |
| Julieta Madrigal - Caring Baker (12) | Amber | 1, 1/2/1 | Dreamborn Mentor Madrigal | On play and whenever she quests: may remove up to 1 damage from chosen character or location | optional ("may") choice, heal target includes locations |
| The Queen - Evil Ruler (12) | Emerald | 1, 2/1/1 | Storyborn Villain Queen Sorcerer | While an opposing damaged character is in play, this character gets +2 ¤ | conditional static stat bonus |
| Mickey Mouse - Experienced Traveler (12) | Amethyst | 3, 2/3/1 | Dreamborn Hero Sorcerer (not inkable) | Quests, if you played another character this turn: may draw | played-this-turn, optional choice |
| Violet Parr - Learning New Powers (12) | Amethyst | 3, 4/2/1 | Storyborn Super Hero | Evasive. On play: may move 1 damage from chosen character to chosen opposing character | two-target choice |

## C. Done in pilot
Woody - Waiting for a Friend, Woody - Leader of the Toys.

## Not needed for Tier 1
Shift, Reckless, Resist (only appear on Tier 2+/other cards).

## D. Inkable flags and text corrections for section B (looked up after 1.6a)
Inkable: **Yes** for Goofy, Daisy, Pluto, Donald, Mirage, Chip, Sneezy, Will o' the Wisp, Bullseye, RC, Violet, Julieta (gallery), LeFou, Sleepy, Bo Peep, The Queen. **No** for Lord MacGuffin and Mickey - Experienced Traveler.
Text corrections:
- Goofy: "you MAY ready chosen character. If you do, they can't quest this turn" (optional first step; the flag step only runs if it was accepted).
- Daisy: quests, if you played a character this turn (any, including herself not possible), may ready ANOTHER chosen character; if you do, they can't quest.
- Pluto/Donald/Mickey: "played ANOTHER character this turn". Donald: each opponent chooses and discards a card.
- Will o' the Wisp: "banished in a challenge", may return to hand (stats 0/3/1, Storyborn only).
- Bullseye: "character named Woody or Jessie in play" (cost reduction 1).
- RC: pay 1 ink each time to quest or challenge.
