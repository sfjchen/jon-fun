/**
 * Holds the lists the original's Kabloom answer box reads beside its item catalogue: the prompts whose clue words it
 * refuses as answers, the first names that 4 or more people in its catalogue share, and the words of its category
 * hints.
 */

/** Pairs of a prompt pattern and the clue words, joined by "|", that the prompt's answer box refuses as an answer. */
export const KABLOOM_CLUES: [RegExp, string][] = [
  [/\bmonths?\b/i, 'January|February|March|April|May|June|July|August|September|October|November|December'],
  [/\ba Buzz\b/, 'Buzz'],
  [/“-stan”/, '-stan'],
  [/\bAmazon rainforest\b/, 'Amazon|The Amazon|Amazon rainforest|The Amazon rainforest|Amazonas|Amazonia'],
  [/\bstatue of Jesus\b/, 'Jesus|Jesus Christ|Christ|Statue|Jesus statue|Christ the Redeemer|Cristo Redentor'],
  [/\bfamous for its canals\b/, 'Canal|Canals|A canal'],
  [/\bits Carnival\b/, 'Carnival|Carnaval|The Carnival|Carnivale'],
  [
    /\bkingdom's palace guards\b/,
    'Kingdom|A kingdom|The kingdom|King|The king|Guards|Palace|Buckingham Palace|Bearskin',
  ],
  [/\bAfrican nation\b/, 'Africa|African'],
  [/\bSouth American country\b/, 'South America'],
  [/\bWorld Cup\b/, 'World Cup|The World Cup|FIFA World Cup'],
  [/\bisland country\b|\bthat's an island\b/, 'island|an island|islands|island nation|island country|an island nation'],
  [/\bthe Pilgrims\b/, 'Pilgrims|The Pilgrims|Pilgrim|Mayflower|The Mayflower'],
  [/\banimal with tusks\b/, 'Tusk|Tusks|Ivory|Horn|Horns|Teeth|Trunk'],
  [/\bchange its color\b/, 'Camouflage|Color|Colour|Colors|Sea animal|Fish'],
  [/\bhas three hearts\b/, 'Heart|Hearts|Three hearts|3 hearts|Heart animal'],
  [/\bcreature with tentacles\b/, 'Tentacle|Tentacles|Arms|Sea creature|Sea monster'],
  [/\bbaby in a pouch\b/, 'Pouch|A pouch|Joey|Joeys|Baby|Marsupial|Marsupials'],
  [/\bhas blue blood\b/, 'Blue|Blue blood|Blood|Copper|Ink|Sea animal'],
  [/\bnose works like a hand\b/, 'Nose|Trunk|A trunk|Hand|Snout|Living animal'],
  [
    /\bUS state named after\b/,
    'Alabama|Alaska|Arizona|Arkansas|California|Colorado|Connecticut|Delaware|Florida|Georgia|Hawaii|' +
      'Idaho|Illinois|Indiana|Iowa|Kansas|Kentucky|Louisiana|Maine|Maryland|Massachusetts|Michigan|' +
      'Minnesota|Mississippi|Missouri|Montana|Nebraska|Nevada|New Hampshire|New Jersey|New Mexico|New York|' +
      'North Carolina|North Dakota|Ohio|Oklahoma|Oregon|Pennsylvania|Rhode Island|South Carolina|' +
      'South Dakota|Tennessee|Texas|Utah|Vermont|Virginia|West Virginia|Wisconsin|Wyoming|Carolina|' +
      'The Carolinas|Washington State|State',
  ],
  [
    /\bicy Delaware River\b/,
    'Delaware|Delaware River|The Delaware|River|Christmas|General|A general|Trenton|Hessians|Boat',
  ],
  [/\bBattle of Waterloo\b/, 'Waterloo|Battle of Waterloo|Battle|Belgium|Commander'],
  [/\bcarved into Mount Rushmore\b/, 'Mount Rushmore|Rushmore|South Dakota|Mountain|President'],
  [/\bpresident who was assassinated\b/, "President|Assassinated|Assassination|Ford's Theatre|Dallas|Shot"],
  [/\bsomeone who ruled France\b/, 'France|French|King|Emperor|King of France|Emperor of France|Paris|Versailles'],
  [/\bAllies in World War II\b/, 'Allies|The Allies|World War II|World War 2|WW2|WWII|D-Day'],
  [/\bcan't walk backwards\b/, 'Backwards|Walk|Walking|Walk backwards'],
  [
    /known as “the King”/,
    'Sun|The Sun|North|North Star|The North Star|Northern Star|The Northern Star|Polaris|Pole Star|' +
      'Sirius|Orion|Star|A star|Stars',
  ],
  [/known as “the King”/, 'King|The King|A king|Kings|Nickname'],
  [/\bchimpanzee as a pet\b/, 'King|The King|Chimp|Chimpanzee|A chimpanzee|A chimp|Monkey|A monkey|Ape|Pet|Superstar'],
  [/\bchimpanzee as a pet\b/, 'Bubbles|Bubbles the chimp'],
  [/\bplayed Superman\b/, 'Superman|The Superman|Super man|Man of Steel|The Man of Steel|Supes'],
  [/\bTV cooking competition\b/, 'Chef|A chef|Celebrity chef|Cooking|Cook|Cooking competition|Cooking show'],
  [
    /\bthree Michelin stars\b/,
    'Chef|A chef|Famous|Famous chef|A famous chef|Michelin|Michelin star|Michelin stars|Three stars|' +
      '3 stars|Three Michelin stars|Michelin Man|The Michelin Man|Restaurant',
  ],
  [
    /\bElvis Presley's daughter\b/,
    "Daughter|Elvis's daughter|Elvis Presley's daughter|Elvis daughter|Husband|Her husband|Star",
  ],
  [/\blife story became a hit movie\b/, 'Singer|A singer|Movie|Biopic|A biopic|Life story'],
]

/** The words a prompt's own words may add to what the answer box reads as a clue, which it never takes as an answer. */
export const KABLOOM_CLUE_STOP = new Set(
  [
    'name pick think which what whats who whose that this with from has had was were have its one word',
    'title song songs track tune hit film movie and for not but ever famous',
  ]
    .join(' ')
    .split(' '),
)

/** The extra clue words a category adds, and the noun its refusal names. */
export const KABLOOM_CATEGORY_WORDS: Record<string, { words: string[]; noun?: string }> = {
  t_tv: {
    words: [
      'tv',
      'television',
      'show',
      'shows',
      'series',
      'drama',
      'dramas',
      'k',
      'kdrama',
      'kdramas',
      'anime',
      'animes',
      'cartoon',
      'cartoons',
      'sitcom',
      'sitcoms',
      'korean',
      'koreans',
      'kpop',
      'pop',
      'game',
      'games',
      'gameshow',
    ],
  },
  t_animal: {
    words: ['sea', 'ocean', 'water', 'marine', 'tree', 'night', 'sonar', 'radar', 'echo', 'sound', 'air'],
    noun: 'animal',
  },
  t_nature: {
    words: ['sea', 'ocean', 'water', 'marine', 'tree', 'night', 'sonar', 'radar', 'echo', 'sound', 'air'],
    noun: 'animal',
  },
}

/** First names that 4 or more people in the original's catalogue share, which alone never name one of them. */
export const KABLOOM_FIRST_NAMES = new Set(
  [
    'a aaron abbas abd abdul abdullah abraham abu adam adolf adolphe afonso agnes ahmad ahmed akira al',
    'alain alan albert alberto alec alejandro aleksandr alessandro alex alexander alexandra alexandre',
    'alexei alexios alexis alfonso alfred ali alice alicia allan alphonse alvaro amanda amy ana anders',
    'andre andrea andreas andrei andrej andres andrew andrey andriy andronikos andy angela ann anna anne',
    'annie anthony antiochus antoine anton antonin antonio arnold arthur ashley atsushi august auguste b',
    'barbara barry basil bela bella ben benedict benjamin benny bernard bernardo bernie betty bill billie',
    'billy blake bob bobby boles bonnie boris brad brendan brian bruce bruno bryan c camille carl carlo',
    'carlos carmen carol caroline carrie catherine cesar cesare charles charlie charlotte chris',
    'christiaan christian christina christine christoph christopher chuck claire clara claude claudia',
    'claudio clement cleopatra clive colin conrad constantine cristian cyril daisuke dan dani daniel',
    'danny darren dave david dean denis dennis diana diane dick didier diego dino dmitry domenico dominic',
    'don donald donna dorothy douglas duncan e ed eddie edgar edith edmond edmund edouard eduard eduardo',
    'edward edwin eleanor elena elias elie elisabeth elizabeth ellen elsa emerson emil emile emilio emily',
    'emma emmanuel emmanuelle emperor enrico enzo eric erich erik ernest ernesto ernst etienne eugene eva',
    'f fabian fabio fanny federico felipe felix feodor ferdinand ferenc fernando frances francesco',
    'francis francisco franco francois francoise frank franz fred frederic frederick friedrich fritz',
    'fyodor g gabriel gaius gary gene geoffrey georg george georges georgy gerald gerard gerd gerhard',
    'gianni giorgio giovanni giuseppe glenn gloria goran gordon graham grand gregory guido guillaume',
    'guillermo gustav gustave gustavo guy h han hans harald harold harry harvey hasan hassan hector',
    'heinrich helen helena helmut henri henry herbert herman hermann hideki hideo hilary hiroki hiroshi',
    'horst howard hugh hugo ian ibn ibrahim igor ilya ingrid irene irving isaac isabella isabelle ismail',
    'ivan ivica j jack jackie jacob jacqueline jacques jake james jamie jan jane janet janos jared',
    'jaroslav jason javier jay jean jeff jeffrey jennifer jens jeremy jerome jerry jerzy jesse jessica',
    'jim jimmy jo joachim joan joao joe joel johan johann johannes john johnny jon jonas jonathan jordan',
    'jorge jose josef joseph josh joshua jozef juan jules julia julian julie julio julius jurgen justin k',
    'karel karen karim karl kate katherine kathryn katie kazuo kelly ken kenneth kevin khalid kieran kim',
    'klaus koji konrad konstantin konstantinos kristen kristin kurt lady lana lara larry lars laszlo',
    'laura lauren laurent lawrence le lea lee lena leo leon leonard leonardo leonid leopold leopoldo',
    'leslie lev lewis li liam lil lily lin linda lionel lisa liu lorenzo louis louise lucas lucius lucy',
    'ludwig luigi luis luke lyudmila madame maggie magnus mahmud makoto malcolm manu manuel marc marcel',
    'marcello marcelo marco marcos marcus margaret margot maria mariano marie marina mario marion mark',
    'marko martha martin mary masaaki masahiro masashi massimo mathieu matt matteo matthew matthias',
    'maurice mauricio max maximilian maya mehmed mehmet mel melanie melissa mia michael michel michelle',
    'miguel mike mikel mikhail milan milos miranda mitsuo mohamed mohammad mohammed monica morgan',
    'muhammad murad mustafa nadia nancy naoki naomi natalia natalie natasha nathan neil nelson nestor',
    'nguyen nicholas nick nico nicolas nicole nigel nikola nikolai nikolay nina noah norman olaf oleg',
    'oleksandr olga oliver olivia omar osamu oscar otto owen p pablo paolo park pat patrice patricia',
    'patrick paul paula paulo pavel pedro pete peter petr phil philip philipp philippe pierre pietro pope',
    'prince princess ptolemy pyotr queen r rachel rafael ragnar ralph ram ramon randy raul ray raymond',
    'rebecca rene ricardo richard rick rita rob robert roberto robin rod rodrigo roger roland romain',
    'roman romanos ron ronald ronnie rose roy rudolf rupert russell ruth ryan ryota saint sally salman',
    'salvador salvatore sam samantha samuel sandra santiago sarah sasha satoshi saul scott sean sebastian',
    'sebastien sergei sergey sergio seth shinji shirley sidney sigismund simon simone sofia sonia sophia',
    'sophie stanis stanley stefan stephen steve steven susan suzanne svetlana tadao takashi takayuki',
    'takeshi tariq taylor ted teresa terry theo theodor theodore theodosius thiago thomas thutmose tim',
    'timothy tom tomas toni tony umberto ursula v valery vanessa vasily vera vicente victor victoria',
    'viktor vince vincent vincenzo vittorio vladimir w walter walther wang warren wayne wenceslaus werner',
    'wilhelm will willem william wolfgang xavier yasuo yevgeny yitzhak yoshinori yoshio yuji yuki yulia',
    'yuri yves zhu zoran',
  ]
    .join(' ')
    .split(' '),
)
