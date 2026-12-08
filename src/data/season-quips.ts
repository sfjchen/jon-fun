/*
 * Pun banks for the seasonal line above the home tiles, keyed by theme, each sorted best first (Jon's rated favorites
 * lead). Each day shows 1 line, the same for every visitor, walking a theme's bank from its first day, and tapping the
 * line steps to the next one. A line is a one-liner, or a { q, a } joke shown with its punchline.
 * A single-day holiday shows its best line on the day and, with 2+ lines, its second on the day before. `general`
 * holds any-day lines; eid, holi, juneteenth, muertos and crossword still hold placeholders. Any past day's lines
 * can be listed again, so the Daily drawer shows the line a picked day had.
 */

/** Names 1 line: a one-liner, or a setup and its punchline. */
export type Quip = string | { q: string; a: string }

import { holidayOn, seasonAt, yearThemeAt } from '@/lib/season'

/** Holds the lines for each theme. */
export const QUIPS = {
  christmas: [
    { q: "what do you call santa's helpers?", a: "subordinate clauses" },
    { q: "what's a parent's favorite carol?", a: "silent night" },
    { q: "did you hear about the man who stole an advent calendar?", a: "he got 25 days" },
    { q: "how did darth vader know what luke got him for christmas?", a: "he felt his presents" },
    "the lights were fine in storage. they've clearly been seeing each other since",
    { q: "what do you call a broke santa claus?", a: "saint nickel-less" },
    { q: "why did the police stop santa and rudolph?", a: "red lights are only allowed at the rear" },
    { q: "how does a christmas tree get ready for a party?", a: "it spruces itself up" },
    { q: "why was santa's little helper sad?", a: "he had low elf-esteem" },
    { q: "i got my wife a fridge for christmas", a: "i can't wait to see her face light up when she opens it" },
    { q: "what's the best christmas present?", a: "a broken drum. you just can't beat it" },
    { q: "why are christmas trees bad at knitting?", a: "they keep dropping their needles" },
    { q: "why did rudolph get bad grades?", a: "he went down in history" },
    { q: "why did the gingerbread man go to the doctor?", a: "he was feeling crummy" },
    { q: "what do you call an elf who sings?", a: "a wrapper" },
    { q: "santa is surprisingly good at public speaking", a: "that guy really knows how to present" },
    { q: "what do you call a reindeer wearing earmuffs?", a: "anything you want. he can't hear you" },
    { q: "what do you call a kid who doesn't believe in santa?", a: "a rebel without a claus" },
    { q: "what's a sheep's favorite carol?", a: "fleece navidad" },
    { q: "what do you call a reindeer with no eyes?", a: "no eye deer" },
    { q: "what do you call people who are afraid of santa?", a: "claustrophobic" },
    { q: "why does santa have 3 gardens?", a: "so he can ho ho ho" },
    { q: "what do you call santa when he stops moving?", a: "santa pause" },
    { q: "how much did santa pay for his sleigh?", a: "nothing. it was on the house" },
    { q: "how is the christmas alphabet different from the regular one?", a: "it has noel" },
    { q: "what do elves do after school?", a: "their gnome work" },
    { q: "what's the most popular wine at christmas dinner?", a: "'do i have to eat my brussels sprouts?'" },
    { q: "what do you call an obnoxious reindeer?", a: "rude-olph" },
    { q: "what do elves learn first in school?", a: "the elf-abet" },
    { q: "why does santa go down the chimney?", a: "because it soots him" },
    { q: "what did the stamp say to the christmas card?", a: "stick with me and we'll go places" },
    { q: "what kind of photos do elves take?", a: "elfies" },
    { q: "what do you call a cat on the beach at christmas?", a: "sandy claws" },
    { q: "what's a christmas tree's favorite candy?", a: "orna-mints" },
    { q: "what do gingerbread men use when they break a leg?", a: "candy canes" },
    { q: "what goes 'oh oh oh'?", a: "santa walking backwards" },
    { q: "what's green, covered in tinsel and goes ribbit?", a: "a mistle-toad" },
    { q: "how do you scare a snowman?", a: "with a hair dryer" },
    { q: "why is santa so good at karate?", a: "he has a black belt" },
    "i tried to tell a wrapping paper joke. it was tearable",
    { q: "why did the christmas tree go to the barber?", a: "it needed a trim" },
    { q: "who delivers presents to cats?", a: "santa paws" },
    { q: "why was the snowman looking through the carrots?", a: "he was picking his nose" },
    { q: "what did the ornament say to the tree?", a: "quit hanging around" },
    { q: "what do you get if you eat the christmas decorations?", a: "tinsel-itis" },
    { q: "what do you call a snowman in july?", a: "a puddle" },
  ],
  christmasEve: [
    "tonight a man breaks into every house and gets thanked",
    { q: "what did adam say the day before christmas?", a: "it's christmas, eve!" },
    "cookies are out. carrots are out. by 11 pm, so are the parents",
    { q: "what's santa's favorite state?", a: "idaho-ho-ho" },
    { q: "what does santa say at the start of a race?", a: "ready, set, ho!" },
  ],
  christmasDay: [
    { q: "what do reindeer hang on their christmas trees?", a: "hornaments" },
    { q: "what did the gingerbread man put on his bed?", a: "a cookie sheet" },
    { q: "how does santa keep track of fireplaces?", a: "he keeps a log" },
    { q: "what did one christmas tree say to the other?", a: "lighten up" },
    { q: "what do you call an elf who won't share?", a: "elfish" },
  ],
  nye: [
    { q: "why does nyc get so much attention on new year's eve?", a: "they drop the ball every year" },
    { q: "why was the calendar nervous on december 31?", a: "its days were numbered" },
    { q: "why do clocks cheer at midnight?", a: "both hands go up" },
    { q: "what happened when an iphone and a firework were arrested?", a: "one was charged, the other let off" },
    { q: "what's count dracula's favorite new year's tradition?", a: "the countdown" },
    "my new year's resolution is to procrastinate. starting tomorrow",
  ],
  newYear: [
    "i'm upgrading from 1080p to 4k this january. it's my new year's resolution",
    "my resolution was to use my velcro wall more. so far i'm sticking to it",
    { q: "what was the broken-down train's new year's resolution?", a: "to get his life back on track" },
  ],
  winter: [
    "i buy my camping gear off-season. now is the winter of our discount tent",
    "it's 0 degrees and the guy in shorts says, 'it's not that bad.'",
    { q: "my favorite winter coat is falling apart", a: "i'll have to sew its seams" },
    { q: "my extra winter weight is finally gone", a: "now i have spring rolls" },
    "the winter olympics start out fine, then it's all downhill",
    { q: "what do snowmen eat for breakfast?", a: "frosted flakes" },
    { q: "how does a snowman get around?", a: "by icicle" },
    { q: "what do you call a snowman with a six-pack?", a: "an abdominal snowman" },
    { q: "what do you get when you cross a snowman with a vampire?", a: "frostbite" },
    { q: "what did one snowman say to the other?", a: "smells like carrots" },
  ],
  puzzleDay: [
    "i'm not one to brag, but i finished a jigsaw in 4 days. the box said 3-5 years",
    { q: "dead trees can never solve a puzzle", a: "they're always stumped" },
    { q: "how does a jigsaw puzzle say goodbye?", a: "piece out" },
  ],
  groundhog: [
    "does anyone know a good groundhog day joke? i keep hearing the same one",
    { q: "can't believe groundhog day came out in 1993", a: "feels like yesterday" },
  ],
  lunarNewYear: [
    "it's the year of the goat. literally the goat",
    { q: "what do goats call their favorite steamed bun?", a: "a baa-o" },
  ],
  valentine: [
    { q: "what did the alchemist say to his valentine?", a: "i think of you periodically" },
    { q: "who is the fish's valentine?", a: "his gill-friend" },
    "i got my girlfriend new beads for her abacus. it's the little things that count",
    { q: "which flower gets the most kisses on valentine's day?", a: "tulips" },
  ],
  eid: [
    'eid mubarak, sweet treats all around',
    'eid mubarak, may your table be full',
    'eid mubarak, with sweets and sunshine',
  ],
  piDay: [
    "i'd tell a pi joke, but it never ends",
    { q: "i don't understand why people celebrate pi day", a: "it's irrational" },
    { q: "what do you call a snake that's 3.14 meters long?", a: "a pi-thon" },
    { q: "who was the roundest knight at the table?", a: "sir cumference. he ate too much pi" },
  ],
  stPatricks: [
    "my tax refund showed up on st. patrick's day. that's the luck of the irs",
    "i'm irish for 1 day. good luck, liver",
  ],
  spring: [
    "the sun gave day and night equal time today. good parenting",
    "today the sun crosses the equator. it didn't even need a passport",
  ],
  holi: [
    'happy holi, color your whole grid',
    'happy holi, may your day be bright',
    'happy holi, spread the colors',
  ],
  easter: [
    { q: "what do you call someone unsure if the easter bunny is real?", a: "an eggnostic" },
    "peeps survive everything. microwaves, time, my teeth",
    { q: "what do you call a line of rabbits walking backwards?", a: "a receding hare-line" },
  ],
  aprilFools: [
    { q: "if april showers bring may flowers, what do mayflowers bring?", a: "pilgrims" },
    { q: "why do eggs make poor pranksters?", a: "they always crack up" },
  ],
  earthDay: [
    "mother earth blows off steam through volcanoes. it's good for her mantle health",
    "the rotation of the earth really makes my day",
    { q: "how can you tell the ocean is friendly?", a: "it waves" },
  ],
  mothersDay: [
    { q: "before my trip to india, i said goodbye to my mother", a: "i said, 'mumbai.'" },
    { q: "why did the baby strawberry cry?", a: "its mother was in a jam" },
  ],
  juneteenth: [
    'happy juneteenth, a day of freedom',
    'happy juneteenth, with joy and reflection',
    'happy juneteenth, june 19, 1865 remembered',
  ],
  fathersDay: [
    { q: "what do you call a man who tells dad jokes but isn't a dad?", a: "a faux pa" },
    { q: "my dad said, 'when one door closes, another opens.'", a: "great dad. lousy cabinet maker" },
    "i caught my son chewing on electrical cords, so i had to ground him",
    "i asked my dad for his best dad joke. he said, 'you.'",
    { q: "what was the baby computer's first word?", a: "data" },
  ],
  summer: [
    "the sun's on a 15-hour shift. someone call hr",
    { q: "why didn't the sun go to college?", a: "it already had a million degrees" },
  ],
  may4th: [
    { q: "what did yoda say when he saw himself in 4k resolution?", a: "hdmi" },
    { q: "what program do jedi use to open pdfs?", a: "adobe wan kenobi" },
    { q: "where did luke get his new hand?", a: "the second-hand store" },
  ],
  tauDay: [
    "tau is what pi would be if it committed",
    "2 pi or not 2 pi",
  ],
  eclipse: [
    { q: "how does the moon cut his hair?", a: "eclipse it" },
    { q: "my son asked if i knew what a solar eclipse was", a: "i said, 'no sun.'" },
    { q: "worst solar eclipse ever", a: "one star" },
    { q: "why did the teacher wear eclipse glasses?", a: "her students were so bright" },
  ],
  perseids: [
    "i am buzz aldrin. second man on the moon. neil before me",
    { q: "why do shooting stars never finish their sentences?", a: "they trail off" },
    "the perseids are the only shower i'll stay up past midnight for",
  ],
  pirate: [
    { q: "where do one-legged pirates eat?", a: "ihop" },
    { q: "what does a pirate do when he's hot?", a: "he turns on the arrr-conditioner" },
    "i just watched a pirated movie. on a scale of 1 to 10, i give it 3.1415926535",
  ],
  fall: [
    { q: "a girl named autumn tried to prank me", a: "i didn't fall for it" },
    "i survived a fall without a parachute. i've also survived 3 other seasons",
    { q: "what's the preacher's favorite fall song?", a: "a-maize-ing grace" },
  ],
  moleDay: [
    { q: "how many guacs are in a bowl of guacamole?", a: "avocado's number" },
    { q: "an atom says, 'i lost an electron.' 'are you sure?'", a: "'i'm positive.'" },
  ],
  diwali: [
    "a single diya can light a thousand more without losing its own light",
    "rangoli takes hours to make and 3 seconds for a toddler to redecorate. call it a collab",
  ],
  halloween: [
    { q: "why don't skeletons fight each other?", a: "they don't have the guts" },
    { q: "what's a ghost's favorite dessert?", a: "i scream" },
    { q: "what do you call a witch at the beach?", a: "a sand-witch" },
    { q: "why are ghosts bad liars?", a: "you can see right through them" },
    { q: "why did the mummy go on vacation?", a: "he needed to unwind" },
  ],
  muertos: [
    'feliz día de los muertos',
    'feliz día de los muertos, marigolds glow',
    'feliz día de los muertos, con cariño',
  ],
  thanksgiving: [
    "i'm not keeping any thanksgiving leftovers this year. i'm quitting cold turkey",
    { q: "why didn't the chef season the turkey?", a: "she ran out of thyme" },
    { q: "where do chemistry majors sit on thanksgiving?", a: "at the periodic table" },
    "this thanksgiving i'm thankful for maps. i don't know where i'd be without them",
  ],
  crossword: [
    'longest night: more time to solve',
    'winter solstice, the night is long, solve',
    'happy crossword day, 1 across: fun',
  ],
  hanukkah: [
    { q: "what do you call a speck in the latke pan?", a: "an unidentified frying object" },
    { q: "what did the loaf say at hanukkah?", a: "happy challah days" },
    { q: "why did the dreidel go to the doctor?", a: "dizzy spells" },
  ],
  backToSchool: [
    { q: "why was the broom late for school?", a: "it over-swept" },
    { q: "i went to school to be a magician but flunked out", a: "too many trick questions" },
  ],
  general: [
    "people who confuse entomology and etymology bug me in ways i can't put into words",
    { q: "what did buzz lightyear say to woody?", a: "a lot" },
    "i told my wife she should embrace her mistakes. she gave me a hug",
    { q: "i asked my kid what he learned at school today", a: "'not enough. i have to go back tomorrow.'" },
    { q: "i'm suing starbucks for bad coffee", a: "their lawyer wants to know on what grounds" },
    { q: "my nickname at school was scarface", a: "i was really good at knitting" },
    { q: "how'd the hipster burn his tongue?", a: "he drank his coffee before it was cool" },
    { q: "why do birds fly south for the winter?", a: "it's much easier than walking" },
    { q: "what do you call a deer with no eyes?", a: "no idea" },
    { q: "what do you call an alligator in a vest?", a: "an investigator" },
    { q: "how does a penguin build its house?", a: "igloos it together" },
    { q: "what do you call cheese by itself?", a: "provolone" },
    { q: "what do you call a peanut in a spacesuit?", a: "an astronut" },
    { q: "why did the scarecrow win an award?", a: "he was outstanding in his field" },
    "i tried to catch some fog yesterday. mist",
    { q: "why do melons have big weddings?", a: "because they cantaloupe" },
    "i used to be a banker, but i lost interest",
    "i wondered why the baseball kept getting bigger. then it hit me",
    { q: "did you hear about the guy who invented the knock-knock joke?", a: "he won the no-bell prize" },
    "i once heard a joke about amnesia, but i forgot how it goes",
    "i've got a great joke about construction, but i'm still working on it",
    "i tried to sue the airline for losing my luggage. i lost my case",
    { q: "what do you call a belt made of watches?", a: "a waist of time" },
    { q: "why did the invisible man turn down the job?", a: "he couldn't see himself doing it" },
    { q: "why can't you hear a pterodactyl in the bathroom?", a: "the p is silent" },
    "i asked the librarian for books on paranoia. she whispered, 'they're right behind you.'",
    { q: "why don't basketball players go on vacation?", a: "they'd get called for traveling" },
    "have you heard about the restaurant called karma? there's no menu. you get what you deserve",
    { q: "why did the bee get married?", a: "he found his honey" },
    "i asked my dog what's 2 minus 2. he said nothing",
    "my dog used to chase people on a bike. it got so bad i had to take his bike away",
    "i used to think i was indecisive. but now i'm not so sure",
    "i hate russian dolls. they're so full of themselves",
    "i ordered a chicken and an egg online. i'll let you know which comes first",
    "i stayed up all night wondering where the sun went. then it dawned on me",
    { q: "what do you call a dinosaur that crashes his car?", a: "tyrannosaurus wrecks" },
    { q: "why did the can crusher quit his job?", a: "it was soda pressing" },
    "is this pool safe for diving? it deep ends",
    { q: "what did the daddy tomato say to the baby tomato?", a: "catch up" },
    "i couldn't remember how to throw a boomerang, but eventually it came back to me",
    { q: "what did the scientist say when he found 2 isotopes of helium?", a: "hehe" },
    { q: "what do you call a number that can't sit still?", a: "a roamin' numeral" },
    { q: "what did the triangle say to the circle?", a: "you're pointless" },
    { q: "what did mars say to saturn?", a: "give me a ring sometime" },
    "i would tell you a chemistry joke, but i know i wouldn't get a reaction",
    { q: "why do java developers wear glasses?", a: "they can't c#" },
    { q: "why was the computer cold?", a: "it left its windows open" },
    { q: "why did the communist fail school?", a: "he got bad marx" },
    { q: "why is snow white a good judge?", a: "she's the fairest of them all" },
    { q: "what do a puzzle and a hairbrush have in common?", a: "they're both head scratchers" },
    { q: "why did the banana go out with the prune?", a: "he couldn't find a date" },
    { q: "what do you call a dinosaur with a great vocabulary?", a: "a thesaurus" },
    { q: "what do you call a can opener that doesn't work?", a: "a can't opener" },
    { q: "if ani is short for anakin and obi for obi-wan, what is luke short for?", a: "a stormtrooper" },
    "i was going to try an all-almond diet, but that's just nuts",
    { q: "what kind of car does an egg drive?", a: "a yolkswagen" },
    { q: "why do cows have hooves instead of feet?", a: "because they lactose" },
    "i'm on a seafood diet. i see food and i eat it",
    "the past, present, and future walked into a bar. it was tense",
    "i got fired from the calendar factory. all i did was take a day off",
    { q: "what do you call a magician who loses his magic?", a: "ian" },
    { q: "what did the green light say to the red light?", a: "don't look, i'm changing" },
    { q: "why do seagulls fly over the sea?", a: "because over the bay, they'd be bagels" },
    "time flies like an arrow. fruit flies like a banana",
    { q: "what do you call a fibbing cat?", a: "a lion" },
    { q: "what do you call an indecisive bee?", a: "a maybe" },
    "i don't trust stairs. they're always up to something",
    "i'm afraid of elevators, so i'm taking steps to avoid them",
    "if you work in a prison library, weigh the prose and the cons",
    { q: "where can you find a whale that plays the flute?", a: "in an orca-stra" },
    { q: "why did the coffee file a police report?", a: "it got mugged" },
    { q: "my yoga instructor only teaches mondays and thursdays", a: "you'd think she'd be more flexible" },
    { q: "what do you call a sleeping bull?", a: "a bulldozer" },
    { q: "what do you call a fake noodle?", a: "an impasta" },
    { q: "what do you call cheese that isn't yours?", a: "nacho cheese" },
    { q: "did you hear about the restaurant on the moon?", a: "great food, no atmosphere" },
    { q: "what do you call a bear with no teeth?", a: "a gummy bear" },
    { q: "what do you call a pile of kittens?", a: "a meow-ntain" },
    { q: "why don't oysters donate to charity?", a: "they're shellfish" },
    { q: "i used to be addicted to the hokey pokey,", a: "but i turned myself around" },
    { q: "i couldn't figure out my seatbelt", a: "then it clicked" },
    { q: "i worked at a shoe recycling shop", a: "it was sole-destroying" },
    { q: "why did i take a job at the bakery?", a: "i kneaded the dough" },
    { q: "did you hear about the claustrophobic astronaut?", a: "he just needed some space" },
    { q: "i told my suitcase there's no vacation this year", a: "now i'm dealing with emotional baggage" },
    { q: "what do you call a factory that makes okay products?", a: "a satisfactory" },
    { q: "what did the zero say to the eight?", a: "nice belt" },
    { q: "why did the bicycle fall over?", a: "it was two-tired" },
    { q: "why couldn't the leopard play hide and seek?", a: "he was always spotted" },
    { q: "i'm friends with 25 letters of the alphabet", a: "i don't know y" },
    { q: "what's the best thing about switzerland?", a: "i don't know, but the flag is a big plus" },
    "never judge a book by its movie",
    { q: "why do ducks make great detectives?", a: "they always quack the case" },
    { q: "why can't you play hide-and-seek with mountains?", a: "they're always peaking" },
    { q: "why did dad bring 2 pairs of pants golfing?", a: "in case he got a hole in one" },
    { q: "how do you get a squirrel to like you?", a: "act like a nut" },
    { q: "what did the buffalo say when his son left for school?", a: "bison" },
    { q: "saturday and sunday are the strongest days", a: "the rest are weekdays" },
    { q: "what kind of puzzles are popular in tombs?", a: "cryptograms" },
    { q: "why was the equal sign so humble?", a: "he knew he wasn't less than or greater than anyone else" },
    { q: "what's the best time to go to the dentist?", a: "tooth-hurty" },
    { q: "how do you throw a party in space?", a: "you planet" },
    { q: "how do you get a baby astronaut to sleep?", a: "you rock-et" },
    { q: "what do you call a pig that does karate?", a: "a pork chop" },
    { q: "why do fish live in salt water?", a: "pepper makes them sneeze" },
    { q: "what's a cat's favorite color?", a: "purr-ple" },
    { q: "what do you call a dog magician?", a: "a labracadabrador" },
    { q: "what do you call a lazy kangaroo?", a: "a pouch potato" },
    { q: "why did the chicken join a band?", a: "it had the drumsticks" },
    { q: "why do cows wear bells?", a: "their horns don't work" },
    { q: "why couldn't the pony sing in the choir?", a: "she was a little hoarse" },
    { q: "what's black and white and red all over?", a: "a sunburned penguin" },
    { q: "why did the cat sit on the computer?", a: "to keep an eye on the mouse" },
    { q: "what did the grape do when it got stepped on?", a: "nothing, it just let out a little wine" },
    { q: "why did the tomato turn red?", a: "it saw the salad dressing" },
    { q: "what do you call a sad strawberry?", a: "a blueberry" },
    { q: "what do you call a bagel that can fly?", a: "a plain bagel" },
    { q: "why did the orange stop?", a: "it ran out of juice" },
    { q: "what do you call a nosy pepper?", a: "jalapeno business" },
    { q: "what's a vampire's favorite fruit?", a: "a blood orange" },
    { q: "how does a cucumber become a pickle?", a: "it goes through a jarring experience" },
    { q: "what's the best thing to put into a pie?", a: "your teeth" },
    "the shovel was a ground-breaking invention",
    { q: "why did the picture go to jail?", a: "it was framed" },
    "i don't trust trees. they seem a bit shady",
    "i'm reading a book about mazes. i got lost in it",
    { q: "why did the stadium get hot after the game?", a: "all the fans left" },
    { q: "what's a skeleton's least favorite room?", a: "the living room" },
    { q: "what do you call a guy with a rubber toe?", a: "roberto" },
    "singing in the shower is fun until you get soap in your mouth. then it's a soap opera",
    { q: "what do you call a fairy that hasn't bathed?", a: "stinkerbell" },
    "a book fell on my head. i've only got my shelf to blame",
    "i'm trying to organize a hide-and-seek tournament, but good players are hard to find",
    { q: "why can't cinderella play soccer?", a: "she's always running away from the ball" },
    { q: "why did the musician get arrested?", a: "he was in treble" },
    { q: "what's beethoven's favorite fruit?", a: "ba-na-na-naaa" },
    { q: "where do polar bears vote?", a: "the north poll" },
    { q: "what's a tornado's favorite game?", a: "twister" },
    { q: "what do clouds wear under their raincoats?", a: "thunderwear" },
    { q: "what did one raindrop say to the other?", a: "two's company, three's a cloud" },
    "i used to play piano by ear, but now i use my hands",
    "there was an explosion at a cheese factory in france. all that was left was de-brie",
    { q: "why are spiders so smart?", a: "they can find everything on the web" },
    { q: "what do you call 2 monkeys that share an amazon account?", a: "prime mates" },
    "i saw a man spill his scrabble tiles on the road. i asked, 'what's the word on the street?'",
    { q: "why did the man put his money in the freezer?", a: "he wanted cold hard cash" },
    { q: "what did the big flower say to the little flower?", a: "hey, bud" },
    { q: "what kind of shoes do ninjas wear?", a: "sneakers" },
    { q: "how do you cut the ocean in half?", a: "with a sea saw" },
    { q: "what do you call a cow during an earthquake?", a: "a milkshake" },
    "i told my doctor i broke my arm in 2 places. he told me to stop going to those places",
    { q: "why do bananas put on sunscreen before the beach?", a: "they might peel" },
    { q: "what do you call a bear in the rain?", a: "a drizzly bear" },
    { q: "why do programmers confuse halloween and christmas?", a: "oct 31 equals dec 25" },
    { q: "a sql query walks into a bar and sees 2 tables", a: "'can i join you?'" },
    "i'd tell you a udp joke, but you might not get it",
    { q: "why do submarines run linux?", a: "you can't open windows underwater" },
    { q: "what do you call 8 hobbits?", a: "a hobbyte" },
    "don't trust atoms. they make up everything",
    { q: "what's the body temperature of a tauntaun?", a: "lukewarm" },
    { q: "why don't chemists like puns?", a: "all the best ones argon" },
    { q: "a photon checks into a hotel. 'any luggage?'", a: "'no, i'm traveling light.'" },
    "never discuss infinity with a mathematician. they can go on about it forever",
    "parallel lines have so much in common. it's a shame they'll never meet",
    "there are 10 kinds of people: those who understand binary and those who don't",
    { q: "why do programmers prefer dark mode?", a: "light attracts bugs" },
    { q: "why was 6 afraid of 7?", a: "7 ate 9" },
    { q: "what did the chemist say when oxygen met magnesium?", a: "omg" },
    { q: "what did one tectonic plate say to the other?", a: "sorry, my fault" },
    { q: "why is the obtuse angle always upset?", a: "it's never right" },
    { q: "how do you stay warm in an empty room?", a: "go to the corner. it's always 90 degrees" },
    "a neutron walks into a bar. 'how much for a drink?' 'for you, no charge.'",
    { q: "what's an astronaut's favorite part of a computer?", a: "the space bar" },
    { q: "what kind of music do planets like?", a: "neptunes" },
    "2 hard problems in computer science: naming things, cache invalidation, and off-by-1 errors",
    { q: "how do trees get on the internet?", a: "they log in" },
    { q: "what do you call a computer that sings?", a: "a dell" },
    { q: "why did the smartphone need glasses?", a: "it lost all its contacts" },
    { q: "why did the developer go broke?", a: "he used up all his cache" },
    "i was going to make a sodium joke, but na",
    "schrodinger's cat walks into a bar. and doesn't",
    "i'm so good at sleeping, i do it with my eyes closed",
    "a man walks into a bar. ouch",
    "i'm reading a book about anti-gravity. i can't put it down",
    "i used to hate facial hair, but then it grew on me",
  ],
  july4: [
    { q: "why are there no independence day knock-knock jokes?", a: "because freedom rings" },
    { q: "why was the firework so happy?", a: "it was bursting with pride" },
  ],
} satisfies Record<string, Quip[]>

/** Names a theme with a pun bank. */
export type QuipTheme = keyof typeof QUIPS

/** Returns a theme's line `day` places into its bank, wrapping around, with bump stepping to later lines. */
export function dailyQuip(theme: QuipTheme, day: number, bump = 0): Quip {
  const bank: readonly Quip[] = QUIPS[theme]
  const i = day + bump
  return bank[((i % bank.length) + bank.length) % bank.length]!
}

/**
 * Returns the pun for a local date in a theme that began on `start`: a holiday's best line on its day, else the next
 * day's holiday's second line when its bank holds 2+, else the theme's line for that many days into its run. A
 * holiday on the date itself beats the next day's eve, and a December holiday that is the running theme just keeps
 * the run's order. A year holiday's run (`ranked`) puts its best line on the main day, its second on the eve, and
 * walks the rest over its other days. A base season (`long`) runs through its own bank first, then the any-day bank.
 */
export function seasonQuip(
  date: Date,
  theme: QuipTheme,
  start: Date,
  bump = 0,
  long = false,
  ranked = false,
): Quip {
  const [y, mo, d] = [date.getFullYear(), date.getMonth(), date.getDate()]
  const k = Math.round(
    (Date.UTC(y, mo, d) - Date.UTC(start.getFullYear(), start.getMonth(), start.getDate())) / 86_400_000,
  )
  const on = (n: number) => holidayOn(new Date(y, mo, d + n))
  const today = on(0)
  if (today) return dailyQuip(today, today === theme && !ranked ? k : 0, bump)
  if (ranked && on(1) === theme) return dailyQuip(theme, 1, bump)
  const next = on(1)
  if (next && next !== theme && QUIPS[next].length >= 2) return dailyQuip(next, 1, bump)
  if (ranked) {
    let taken = 0
    for (let i = 1; i <= k; i++) if (on(-i) === theme || on(1 - i) === theme) taken++
    return dailyQuip(theme, k + 2 - taken, bump)
  }
  const own = QUIPS[theme].length
  if (!long || k + bump < own) return dailyQuip(theme, k, bump)
  return dailyQuip('general', k + bump - own)
}

/**
 * Returns the pun line for a moment with `bump` swaps: December's season bank (Christmas from Dec 1, New Year's Eve
 * from Dec 26, New Year's Day from Jan 1), else the year theme's. A base season walks its own bank, then the any-day
 * bank, and a holiday run is ranked best first from its main day.
 */
export function quipAt(now: number, bump = 0): Quip {
  const date = new Date(now)
  const s = seasonAt(now)
  if (s?.phase === 'xmas') return seasonQuip(date, 'christmas', new Date(s.year, 11, 1), bump)
  if (s?.phase === 'nye') return seasonQuip(date, 'nye', new Date(s.year, 11, 26), bump)
  if (s) return seasonQuip(date, 'newYear', new Date(s.year + 1, 0, 1), bump)
  const t = yearThemeAt(now)!
  const base = t.id === 'winter' || t.id === 'spring' || t.id === 'summer' || t.id === 'fall'
  return seasonQuip(date, t.id, t.start, bump, base, !base)
}

/**
 * Lists a YYYY-MM-DD day's lines in the order the pun line showed them, the day's own line first and then each swap,
 * until its bank wraps back to a line already listed or 40 lines.
 */
export function dayQuips(day: string): Quip[] {
  const [y, m, d] = day.split('-').map(Number)
  const noon = new Date(y!, m! - 1, d!, 12).getTime()
  const out: Quip[] = []
  const seen = new Set<string>()
  for (let b = 0; out.length < 40; b++) {
    const q = quipAt(noon, b)
    const k = JSON.stringify(q)
    if (seen.has(k)) break
    seen.add(k)
    out.push(q)
  }
  return out
}
