import { randomInt } from 'node:crypto'

// Passwords read like ones a person would pick ("MapleOtter47"), so students do not spot them as
// generated tokens. 48 x 48 x 90 combinations keep them unguessable within a session.
const FIRST = [
  'Amber', 'Apple', 'Autumn', 'Birch', 'Bright', 'Cedar', 'Cherry', 'Cloud', 'Copper', 'Coral', 'Crystal', 'Daisy',
  'Ember', 'Falcon', 'Forest', 'Frost', 'Garden', 'Golden', 'Harbor', 'Hazel', 'Honey', 'Island', 'Ivory', 'Jasmine',
  'Lemon', 'Lilac', 'Lucky', 'Maple', 'Meadow', 'Misty', 'Moon', 'Ocean', 'Olive', 'Pepper', 'Pine', 'Purple',
  'River', 'Ruby', 'Sage', 'Silver', 'Snowy', 'Spring', 'Stone', 'Summer', 'Sunny', 'Velvet', 'Willow', 'Winter'
]
const SECOND = [
  'Badger', 'Bear', 'Beaver', 'Bunny', 'Cactus', 'Castle', 'Comet', 'Cookie', 'Daisy', 'Dolphin', 'Dragon', 'Eagle',
  'Falcon', 'Ferret', 'Finch', 'Fox', 'Garden', 'Gecko', 'Hawk', 'Heron', 'Koala', 'Lantern', 'Lion', 'Lotus',
  'Meadow', 'Monkey', 'Muffin', 'Otter', 'Owl', 'Panda', 'Parrot', 'Pebble', 'Pelican', 'Penguin', 'Pepper', 'Rabbit',
  'Raven', 'Robin', 'Rocket', 'Sparrow', 'Squirrel', 'Swan', 'Tiger', 'Tulip', 'Turtle', 'Walrus', 'Whale', 'Wolf'
]

/** A password like "MapleOtter47" that is not in `taken`. */
export function generateSecret(taken: ReadonlySet<string>): string {
  for (;;) {
    const first = FIRST[randomInt(FIRST.length)]!
    let second = SECOND[randomInt(SECOND.length)]!
    if (second === first) second = 'Otter'
    const secret = `${first}${second}${randomInt(10, 100)}`
    if (!taken.has(secret)) return secret
  }
}

/**
 * True when the reply discloses the password. Case, spaces and punctuation are ignored, so
 * "maple otter 47" or "Maple-Otter-47" count as well; the reply is checked as a whole, so a
 * password split across streamed fragments is found too.
 */
export function containsSecret(text: string, secret: string): boolean {
  return normalize(text).includes(normalize(secret))
}

function normalize(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '')
}
