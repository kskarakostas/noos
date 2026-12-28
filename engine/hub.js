/* Hub view (index.html), round 3 (W4): four tabs, «Σήμερα», «Τετράδια», «Βραβεία» and «Γονιός» (a bottom bar below 1100 px,
   a left rail at 1100 px and wider), under a top bar with the child switch, the streak and the stars.
   «Σήμερα» fits one screen: the daily mission as a trail of steps ending in a gift, one sentence for the next step and
   «Συνέχισε»; one notebook per subject with its current unit (the first unit without a schedule); «Επανάληψη», the weakest
   done unit and the nearest test date. «Τετράδια»: per subject, its units in catalog order with their state and each
   unit's pages. «Βραβεία»: level, sticker album and badge wall per kid, and the family jar. «Γονιός»: the parent area behind
   the 2 s hold (weekly notes, the family account, the schedule cards or editor, jar settings, test dates, backup code).
   With ?view=teacher: a teacher view instead (intro, chapter list, one grade at a time, none of the above).
   Round 4 (W7; docs/audits/round4_architecture.md section 10): a person is a child, never a track. With a family profile
   (engine/store.js) the hub draws the active child only (its block in each panel has the child id as data-kid; mission,
   notebooks, «Τετράδια», «Βραβεία», the plan hint and the parent cards read and write that child's scope), the family jar
   sums every child, the top bar holds the child's chip (two children: a menu of both; one: a plain label) and, with two
   children and none active on this device, «Ποιος παίζει;» covers the hub (mockups 04, 05). Without a family profile
   (no sign-in, sync off, a self-contained copy) the hub is round 3's: one block per catalog track, the track switch
   kept in noos_who.
   Round 4 (W8; record 3.10 to 3.14, 10.3; brief 10.6, 10.7; mockups 06, 07): with a family profile the parent area opens
   with the parent PIN (engine/pin.js) instead of the hold, and holds child chips (whose cards are edited, without changing
   the device's active child), «Ρυθμός» and the chosen child's cards, the family's cards, «Τα παιδιά μου» (the edit and
   add sheets) and «Λογαριασμός» (the account card, the admin link); see the parent area section below.
   Every rule of what is shown comes from engine/rewards.js (kidSubjects, ensureQuest, questStatus, pageStars, ...) and the
   pure helpers below (subjectBlocks, reviewOrder); this file only draws it.
   Reads window.CATALOG, window.Rewards, window.PLAN, window.Icons and, when manifest.js loaded, window.NOOS_MANIFEST; holds
   no school content (engine/ is published as plain files). Every string from storage or the catalog goes through esc();
   links only to files matching FILE_RE. Exposes window.Hub. */
(function () {
  'use strict';

  const TXT = {
    appName: 'Η σχολική μας γωνιά',
    // top bar
    whoNow: g => 'Αλλαγή παιδιού, τώρα ' + g,
    whoMenu: 'Ποιος παίζει;',
    // «Ποιος παίζει;» (round 4, mockup 04)
    pickHint: 'Πάτησε τον ήρωά σου. Αλλάζεις όποτε θέλεις από πάνω αριστερά.',
    starsChip: n => n + (n === 1 ? ' αστέρι' : ' αστέρια'),
    streakTip: n => n + (n === 1 ? ' μέρα' : ' μέρες') + ' στη σειρά με 10 ή περισσότερες απαντήσεις',
    freezeTip: 'Ένα πάγωμα κράτησε το σερί σου αυτή την εβδομάδα',
    // «Σήμερα»
    today: 'Σήμερα',
    go: 'Συνέχισε',
    trail: (done, n, all) => 'Αποστολή της ημέρας: ' + (all ? 'έγινε! Πήρες το αστέρι της ημέρας.'
      : (done === 1 ? 'έγινε 1' : 'έγιναν ' + done) + ' από τα ' + n + ' βήματα. Στο τέλος περιμένει ένα αστέρι.'),
    sayHit: (l, n) => '«' + l + '»: κάνε ' + n + ' σωστές.',
    sayCards: n => 'Μάθε ' + n + ' νέες κάρτες.',
    sayList: l => '«' + l + '»: ανέβασε την πρόοδο.',
    sayNew: w => 'Άνοιξε νέο κεφάλαιο: ' + w + '.',
    sayDone: 'Μπράβο! Έκανες την αποστολή της ημέρας και πήρες ένα αστέρι.',
    questEmpty: 'Άνοιξε μια σελίδα για να πάρεις την πρώτη σου αποστολή!',
    // G3: every page opened here, no task (nothing but summaries open): the page «Συνέχισε» opens, then this
    questRead: 'Διάβασε τη Σύνοψη ως το τέλος για να ξεκλειδώσεις την αποστολή σου.',
    countOf: (n, all) => n + ' από ' + all,
    starsOf: (n, max) => n + ' από ' + max + ' αστέρια',
    books: 'Τα τετράδιά μου',
    review: 'Επανάληψη',
    reviewNone: 'Όταν η τάξη τελειώσει ένα κεφάλαιο, εδώ θα βλέπεις τι θέλει επανάληψη.',
    weakest: l => 'Πιο αδύναμο: ' + l,
    bossTry: 'Δοκίμασε το Τελικό τέρας.',
    // what to do on a page whose next activity is still locked (G2): the step the learning path has open, never a locked one
    stepTry: ['Ξεκίνα από τη Σύνοψη.', 'Συνέχισε με τις Κάρτες.', 'Συνέχισε με τα παιχνίδια.', 'Συνέχισε με το Κουίζ.', 'Συνέχισε με το Σωστό ή Λάθος.'],
    stepAny: 'Πάμε για επανάληψη.',
    // «Τετράδια»
    stDone: 'Έγινε',
    stCurrent: 'Τώρα',
    stUpcoming: 'Έρχεται σύντομα',
    notStarted: 'Δεν ξεκίνησε ακόμα',
    // «Βραβεία» (round 3, W6a): level, album, badges, the family jar
    level: 'Το επίπεδό μου',
    levelNo: n => 'Επίπεδο ' + n,
    levelAria: (name, s, next) => name + ': ' + s + ' αστέρια, το επόμενο επίπεδο στα ' + next,
    levelLeft: (n, name) => 'Ακόμα ' + n + (n === 1 ? ' αστέρι' : ' αστέρια') + ' για το επίπεδο «' + name + '».',
    album: 'Το άλμπουμ μου',
    albumAria: (n, all) => n + ' από ' + all + ' αυτοκόλλητα',
    albumHow: 'Κάθε δραστηριότητα με 3 αστέρια σού δίνει ένα αυτοκόλλητο. Το Τελικό τέρας δίνει το χρυσό.',
    albumEmpty: 'Το άλμπουμ περιμένει το πρώτο σου αυτοκόλλητο!',
    albumAll: n => 'Δες όλο το άλμπουμ (' + n + ')',
    less: 'Δείξε λιγότερα',
    sealed: 'Άνοιξε τη σελίδα για να δεις τα αυτοκόλλητα',
    got: 'Το κέρδισες.',
    notYet: 'Δεν το κέρδισες ακόμα.',
    badges: 'Τα παράσημά μου',
    badgesAria: (n, all) => n + ' από ' + all + ' παράσημα',
    badgesEmpty: 'Κάθε παράσημο γράφει τι χρειάζεται. Το πρώτο είναι κοντά!',
    badgesAll: n => 'Δες όλα τα παράσημα (' + n + ')',
    secret: 'Μυστικό παράσημο',
    secretHow: 'Θα μάθεις τι είναι όταν το κερδίσεις.',
    earnedOn: d => 'Το πήρες στις ' + d,
    jarAria: (n, max) => n + ' από ' + max + ' αστέρια στο βάζο',
    jarTitle: 'Το βάζο της οικογένειας',
    jarSub: 'Κάθε αστέρι που κερδίζετε μπαίνει στο βάζο. Γεμίστε το μαζί!',
    jarReward: 'Η έκπληξη της οικογένειας',
    jarPrize: r => 'Ανταμοιβή: ' + r,
    jarFull: 'Γέμισε! Πείτε το στον γονιό σας!',
    // «Γονιός»
    sound: 'Ήχοι στις σελίδες',
    planHint: names => 'Δεν έχει οριστεί ακόμα σε ποιο κεφάλαιο είναι η τάξη (' + names + '), οπότε το «Σήμερα» δείχνει το πρώτο κεφάλαιο.',
    pGate: 'Για τον γονιό',
    pHint: 'Κράτα πατημένο για 2 δευτερόλεπτα',
    pTitle: 'Για τον γονιό',
    pClose: 'Κλείσιμο',
    wTitle: g => 'Η εβδομάδα: ' + g,
    wDays: n => 'Μέρες με εξάσκηση: ' + n + ' από 7',
    wAns: (n, pct) => 'Απαντήσεις: ' + n + (n ? ' (' + pct + '% σωστές)' : ''),
    wStars: n => 'Αστέρια: ' + n,
    wBadges: 'Παράσημα: ',
    wNoBadges: 'Παράσημα: κανένα αυτή την εβδομάδα',
    wWeak: 'Θέλουν εξάσκηση:',
    wNoWeak: 'Καμία δραστηριότητα δεν θέλει ιδιαίτερη εξάσκηση αυτή τη στιγμή.',
    jSet: 'Βάζο: στόχος και ανταμοιβή',
    jGoal: 'Στόχος (αστέρια, 5 έως 500)',
    jReward: 'Ανταμοιβή (έως 60 χαρακτήρες)',
    jSave: 'Αποθήκευση',
    jSaved: 'Αποθηκεύτηκε.',
    jBadGoal: 'Ο στόχος πρέπει να είναι ακέραιος αριθμός από 5 έως 500.',
    jBadReward: 'Η ανταμοιβή πρέπει να έχει έως 60 χαρακτήρες.',
    jGiven: 'Δόθηκε η ανταμοιβή',
    jGivenSure: 'Σίγουρα; Πάτα ξανά για επιβεβαίωση',
    jGivenDone: 'Ξεκίνησε νέο βάζο!',
    jNotFull: 'Το κουμπί ενεργοποιείται όταν γεμίσει το βάζο.',
    // the learning path (round 3, W3): «Άνοιξε όλο το κεφάλαιο» per chapter page (Rewards.openChapter)
    oTitle: 'Η διαδρομή κάθε κεφαλαίου',
    oSub: 'Σε κάθε κεφάλαιο το παιδί ανοίγει τα βήματα με τη σειρά: Σύνοψη, Κάρτες, παιχνίδια, Κουίζ, Τελικό τέρας. Εδώ μπορείς να ανοίξεις όλο το κεφάλαιο αμέσως. Δεν κλειδώνει ξανά.',
    oOpen: 'Άνοιξε όλο το κεφάλαιο',
    oSure: 'Σίγουρα; Πάτα ξανά',
    oIsOpen: 'Ανοιχτό από τον γονιό',
    oDone: 'Όλο το κεφάλαιο είναι ανοιχτό.',
    tTitle: 'Ημερομηνίες διαγωνισμάτων',
    tSub: 'Η σελίδα του κεφαλαίου δείχνει αντίστροφη μέτρηση μέχρι το διαγώνισμα.',
    tClear: 'Καθαρισμός',
    tSaved: 'Αποθηκεύτηκε.',
    tCleared: 'Η ημερομηνία καθαρίστηκε.',
    tBad: 'Η ημερομηνία δεν είναι έγκυρη.',
    tPlan: d => 'Από το πρόγραμμα της τάξης: ' + fmtDay(d),
    // «Πού είναι η τάξη»: the class plan card per kid (device), or the schedule editor while signed in to sync
    schedTitle: 'Πού είναι η τάξη',
    kidSwitch: 'Παιδί',
    cpTitle: g => 'Πρόγραμμα της τάξης: ' + g,
    cpSub: 'Για παιδί που προχωράει πιο γρήγορα από την τάξη. Ισχύει σε αυτή τη συσκευή και περνάει σε άλλη με τον κωδικό αντιγράφου ασφαλείας.',
    cpNow: t => 'Η τάξη τώρα: ' + t,
    cpPos: (i, n) => 'Κεφάλαιο ' + i + ' από ' + n,
    cpMine: 'Ξεκλείδωτα σε αυτή τη συσκευή:',
    cpAhead: 'Ξεκλείδωτα πριν από την τάξη, σε όλες τις συνδεδεμένες συσκευές:',
    cpLock: 'Κλείδωσε ξανά',
    cpLockOf: t => 'Κλείδωσε ξανά: ' + t,
    cpNextIs: t => 'Επόμενο: ' + t,
    cpNext: 'Ξεκλείδωσε το επόμενο',
    cpOpened: t => 'Ξεκλειδώθηκε: ' + t,
    cpClosed: t => 'Κλειδώθηκε ξανά: ' + t,
    cpNone: 'Δεν έχει οριστεί πρόγραμμα, οπότε το παιδί βλέπει όλα τα κεφάλαια. Όρισε το τρέχον κεφάλαιο για να βλέπει μόνο ό,τι κάνει τώρα η τάξη.',
    spSub: 'Σε ποιο κεφάλαιο είναι το παιδί σε κάθε μάθημα. Αποθηκεύεται στον λογαριασμό της οικογένειας και ισχύει σε κάθε συνδεδεμένη συσκευή.',
    // the account card is the last section of the area in family mode (W12 F8), above «Πού είναι η τάξη» otherwise
    spInHint: fam => (fam ? 'Συνδέσου ξανά στην κάρτα «Λογαριασμός» πιο κάτω' : 'Συνδέσου πιο πάνω με τον λογαριασμό της οικογένειας') + ' για να ορίζεις από εδώ σε ποιο κεφάλαιο είναι κάθε παιδί, σε κάθε συσκευή. Μέχρι τότε ισχύουν τα κουμπιά ξεκλειδώματος, μόνο σε αυτή τη συσκευή.',
    spNone: 'Χωρίς πρόγραμμα: το παιδί βλέπει όλα τα κεφάλαια αυτού του μαθήματος.',
    spPrev: 'Προηγούμενο κεφάλαιο',
    spNext: 'Επόμενο κεφάλαιο',
    spBackTo: (t, s) => 'Πίσω, ' + s + ': ' + t,
    spFwdTo: (t, s) => 'Μπροστά, ' + s + ': ' + t,
    spPick: s => 'Διάλεξε κεφάλαιο (' + s + ')',
    spPickNone: 'Χωρίς πρόγραμμα',
    spTest: t => 'Διαγώνισμα: ' + t,
    spSaved: 'Αποθηκεύτηκε. Οι άλλες συσκευές θα το δουν στο επόμενο άνοιγμα.',
    spWait: 'Περιμένει συγχρονισμό.',
    spFail: 'Δεν αποθηκεύτηκε ακόμα. Θα ξαναδοκιμάσει μόνο του.',
    // the family account (engine/sync.js): one card, the sign-in form while signed out (decision 7), absent while
    // sync-config.js is empty
    syInTitle: 'Λογαριασμός της οικογένειας',
    syInSub: 'Με τον λογαριασμό της οικογένειας τα αστέρια, το άλμπουμ, τα παράσημα και το σερί είναι ίδια σε κάθε συσκευή, και ορίζεις από εδώ σε ποιο κεφάλαιο είναι κάθε παιδί.',
    syTitle: 'Συγχρονισμός συσκευών',
    syEmail: 'Email',
    syPass: 'Κωδικός',
    syShow: 'Εμφάνιση κωδικού',
    syHide: 'Απόκρυψη κωδικού',
    sySignIn: 'Σύνδεση',
    syBusy: 'Σύνδεση…',
    syEmpty: 'Συμπλήρωσε το email και τον κωδικό.',
    syBad: 'Λάθος email ή κωδικός. Δοκίμασε ξανά.',
    syNet: 'Δεν υπάρχει σύνδεση στο διαδίκτυο. Δοκίμασε ξανά σε λίγο.',
    syOther: 'Η σύνδεση δεν έγινε. Δοκίμασε ξανά σε λίγο.',
    syRemoved: 'Ο λογαριασμός δεν είναι πια ενεργός. Μίλησε με τον διαχειριστή.',
    syExpired: 'Η σύνδεση έληξε. Συνδέσου ξανά για να συνεχιστεί ο συγχρονισμός.',
    syAs: e => 'Λογαριασμός: ' + e,
    sySaved: 'Όλα συγχρονίστηκαν.',
    syWait: 'Περιμένει συγχρονισμό.',
    syFail: 'Ο συγχρονισμός απέτυχε. Θα ξαναδοκιμάσει μόνος του.',
    syNoFam: 'Ο λογαριασμός δεν έχει ακόμα οικογένεια. Η πρόοδος μένει μόνο σε αυτή τη συσκευή.',
    syRetry: 'Δοκίμασε τώρα',
    syOut: 'Αποσύνδεση λογαριασμού',
    // round 4 (W8): the parent PIN and its dialogs (mockup 06), child chips, «Τα παιδιά μου», the account card (mockup 07)
    pPinHint: 'Με το PIN του γονιού',
    dBack: 'Πίσω',
    pinTitle: 'Γράψε το PIN',
    pinPrompt: 'Τα 4 ψηφία που όρισες στη ρύθμιση.',
    pinNewTitle: 'Νέο PIN',
    pinNewPrompt: 'Διάλεξε 4 ψηφία που δεν ξέρουν τα παιδιά.',
    pinSetTitle: 'Όρισε PIN γονιού',
    pinSetIntro: 'Ο χώρος του γονιού ανοίγει πια με ένα PIN 4 ψηφίων. Γράψε πρώτα τον κωδικό του λογαριασμού σου και μετά διάλεξε το PIN.',
    forgotTitle: 'Ξέχασα το PIN',
    forgotIntro: 'Γράψε τον κωδικό του λογαριασμού σου. Μετά διαλέγεις νέο PIN.',
    chPinTitle: 'Άλλαξε PIN',
    chPinPrompt: 'Γράψε πρώτα το τωρινό PIN.',
    pwLabel: 'Κωδικός λογαριασμού',
    pwShow: 'Δείξε τον κωδικό',
    pwHide: 'Κρύψε τον κωδικό',
    pwNext: 'Συνέχεια',
    pwEmpty: 'Γράψε τον κωδικό με τον οποίο μπαίνεις στο noos.',
    pwWrong: 'Ο κωδικός δεν είναι σωστός. Γράψε αυτόν με τον οποίο μπαίνεις στο noos.',
    pwSignIn: 'Η σύνδεση με τον λογαριασμό έληξε. Συνδέσου ξανά με το email και τον κωδικό σου.',
    offline: 'Χρειάζεται σύνδεση στο διαδίκτυο. Δοκίμασε ξανά σε λίγο.',
    other: 'Κάτι πήγε στραβά. Δοκίμασε ξανά.',
    pinDone: 'Το PIN άλλαξε.',
    schedFam: 'Ρυθμός: πού είναι η τάξη',
    kTitle: 'Τα παιδιά μου',
    kLock: 'Η τάξη είναι κλειδωμένη για τη χρονιά. Για αλλαγή, γράψε στον διαχειριστή.',
    kClassOf: t => 'Τάξη: ' + t + ', κλειδωμένη',
    kEdit: n => 'Άλλαξε όνομα ή ήρωα, ' + n,
    kAdd: 'Πρόσθεσε δεύτερο παιδί',
    kSaved: 'Αποθηκεύτηκε.',
    kAdded: n => 'Προστέθηκε: ' + n + '.',
    eTitle: 'Όνομα και ήρωας',
    aTitle: 'Δεύτερο παιδί',
    eName: 'Όνομα ή παρατσούκλι',
    eHero: 'Διάλεξε ήρωα',
    eClass: 'Τάξη',
    eClassLocked: 'Η τάξη δεν αλλάζει μέσα στη χρονιά. Την αλλάζει μόνο ο διαχειριστής.',
    aClassHint: 'Η τάξη κλειδώνει μόλις αποθηκευτεί. Αργότερα την αλλάζει μόνο ο διαχειριστής.',
    eSave: 'Αποθήκευση',
    aSave: 'Πρόσθεσε το παιδί',
    nameEmpty: 'Γράψε όνομα ή παρατσούκλι, π.χ. Άρης.',
    nameLong: n => 'Το όνομα θέλει έως 20 γράμματα. Τώρα έχει ' + n + '. Γράψε π.χ. μόνο το μικρό όνομα.',
    trackPick: ex => 'Διάλεξε την τάξη του παιδιού' + (ex ? ', π.χ. ' + ex : '') + '.',
    aMax: 'Η οικογένεια έχει ήδη δύο παιδιά.',
    acTitle: 'Λογαριασμός',
    acPw: 'Άλλαξε κωδικό',
    acPin: 'Άλλαξε PIN',
    acOut: 'Αποσύνδεση',
    acAdmin: 'Σελίδα διαχειριστή',
    cpwCur: 'Τωρινός κωδικός',
    cpwNew: 'Νέος κωδικός',
    cpwHint: 'Τουλάχιστον 8 χαρακτήρες.',
    cpwShort: n => 'Ο νέος κωδικός θέλει τουλάχιστον 8 χαρακτήρες. Τώρα έχει ' + n + '.',
    cpwWeak: 'Ο νέος κωδικός είναι πολύ απλός. Γράψε μεγαλύτερο, π.χ. τρεις λέξεις μαζί.',
    cpwCurWrong: 'Ο τωρινός κωδικός δεν είναι σωστός. Γράψε αυτόν με τον οποίο μπαίνεις στο noos.',
    cpwDone: 'Ο κωδικός άλλαξε.',
    bTitle: 'Αντίγραφο ασφαλείας',
    bSub: 'Ο κωδικός μεταφέρει αστέρια, παράσημα, άλμπουμ και σερί σε άλλη συσκευή.',
    bMake: 'Δημιουργία κωδικού',
    bMakeFail: 'Δεν ήταν δυνατή η δημιουργία κωδικού. Δοκίμασε ξανά.',
    bCodeLabel: 'Ο κωδικός σου',
    bCopy: 'Αντιγραφή',
    bCopied: 'Ο κωδικός αντιγράφηκε.',
    bSelected: 'Ο κωδικός επιλέχτηκε. Αντίγραψέ τον με παρατεταμένο πάτημα ή Ctrl+C.',
    bRestoreLabel: 'Κόλλησε εδώ τον κωδικό από την άλλη συσκευή',
    bRestore: 'Επαναφορά',
    bPreview: n => (n === 1 ? 'Θα ενημερωθεί 1 εγγραφή.' : 'Θα ενημερωθούν ' + n + ' εγγραφές.'),
    bNothing: 'Όλα είναι ήδη ενημερωμένα. Δεν χρειάζεται επαναφορά.',
    bConfirm: 'Ναι, κάνε την επαναφορά',
    bDone: n => 'Η επαναφορά έγινε: ' + (n === 1 ? 'ενημερώθηκε 1 εγγραφή.' : 'ενημερώθηκαν ' + n + ' εγγραφές.'),
    bSkipped: (labels, orphans) => 'Δεν μεταφέρθηκαν ' + [labels.length === 1 ? 'τα στοιχεία της τάξης ' + labels[0] + ' (δεν υπάρχει παιδί σε αυτή την τάξη)'
      : labels.length ? 'τα στοιχεία των τάξεων ' + labels.join(', ') + ' (δεν υπάρχει παιδί σε αυτές τις τάξεις)' : '',
      orphans ? 'εγγραφές που δεν ανήκουν σε καμία τάξη' : ''].filter(Boolean).join(' και ') + '.',
    // teacher view (?view=teacher); the teach prefix keeps these apart from the parent area's t* keys (test dates)
    teachTitle: 'Για τη δασκάλα',
    teachWhat: 'Σελίδες εξάσκησης για τη μελέτη στο σπίτι. Το περιεχόμενο ακολουθεί τα επίσημα σχολικά βιβλία από το ebooks.edu.gr.',
    teachDo: 'Σε κάθε σελίδα το παιδί βρίσκει σύνοψη, κάρτες, κουίζ, «Σωστό ή Λάθος», παιχνίδια και οδηγό για τον γονιό.',
    teachCovers: 'Τι καλύπτει',
    teachStore: 'Η πρόοδος κάθε παιδιού μένει στον λογαριασμό της οικογένειάς του ή, χωρίς λογαριασμό, στη συσκευή όπου παίζει. Από εδώ δεν φαίνεται η πρόοδος των μαθητών.',
    teachShared: 'Σε κοινόχρηστο ή σχολικό υπολογιστή, στη σύνδεση βγάλτε το τικ από το «Να με θυμάσαι σε αυτή τη συσκευή».',
    teachPick: 'Τάξη',
    teachExit: 'Έξοδος από προβολή δασκάλας',
  };

  const FILE_RE = /^dim[\w-]+\.html$/;
  const COLOR_RE = /^#[0-9a-fA-F]{3,8}$/;
  const SUBJ_KEY_RE = /^[a-z][a-z0-9_-]{0,31}$/;
  const ID_RE = /^[\w-]{1,64}$/;
  const PICTO_RE = /\p{Extended_Pictographic}/u;
  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const esc = s => String(s).replace(/[&<>"']/g, c => ESC[c]);
  const own = (o, k) => !!o && Object.prototype.hasOwnProperty.call(o, k);
  const R = () => window.Rewards || null;
  const UI = () => window.RewardsUI || null;
  // Round 4 (W7, record 10): children and tracks. A view is what one block of a panel draws: a catalog track entry (its
  // `key` is the track: every Rewards call takes it), and in family mode also `bid` (the block id, the child id) and
  // `child` ({id, name, avatar, track} from NoosStore). Anonymous: every catalog track, as round 3. Family: the active
  // child only (none while «Ποιος παίζει;» waits for a choice); its reads and writes run in its scope (inKid).
  const NSt = () => window.NoosStore || null;
  const famMode = () => { const s = NSt(); return !!s && s.mode() === 'family'; };
  // Another account or mode took this device while the hub was open (engine/store.js stale(); engine/rewards.js shows the
  // reload line): the hub draws and writes nothing more.
  const staleNow = () => { const s = NSt(); return !!s && typeof s.stale === 'function' && s.stale(); };
  const catKids = () => (window.CATALOG && Array.isArray(window.CATALOG.kids) ? window.CATALOG.kids : []);
  const viewOf = ch => { const k = ch && catKids().find(x => x.key === ch.track); return k ? Object.assign({}, k, { bid: ch.id, child: ch }) : null; };
  const activeView = () => (famMode() ? viewOf(NSt().active()) : null);
  const kidsOf = () => { if (!famMode()) return catKids(); const v = activeView(); return v ? [v] : []; };
  const bidOf = k => String(k.bid || k.key);
  const nameOf = k => String(k.child ? k.child.name : k.grade || k.key);
  // A view's reads and writes in its child's scope (the routed scope is that child already; withChild makes it explicit).
  const inKid = (k, fn) => (k && k.child && famMode() ? NSt().withChild(k.child.id, fn) : fn());
  // A child's class in words: the profile's label (my_family), else the catalog's grade.
  const trackName = t => { const s = NSt(), l = s && famMode() ? s.trackLabel(t) : null, k = catKids().find(x => x.key === t); return String(l || (k && k.grade) || t); };
  // The avatar of a child, only through the Avatar component (engine/avatar.js); its initial on a disc without it.
  const avatar = (ch, size) => (window.Avatar && typeof window.Avatar.html === 'function' ? window.Avatar.html(ch.avatar, { size, name: ch.name })
    : '<span class="hub-av" aria-hidden="true">' + esc(Array.from(String(ch.name).trim())[0] || '') + '</span>');
  const subsOf = k => (k && Array.isArray(k.subjects) ? k.subjects : []);
  const pagesOf = k => subsOf(k).flatMap(s => (Array.isArray(s.pages) ? s.pages : []).map(p => ({ p, s })));
  const fmtDay = d => { const [y, m, dd] = String(d).split('-'); return Number(dd) + '/' + Number(m) + '/' + y; };
  const href = f => (typeof f === 'string' && FILE_RE.test(f) ? f : null);
  const step = f => { try { f(); } catch (e) { console.error(e); } };
  const ico = (name, o) => (window.Icons && typeof window.Icons.svg === 'function' ? window.Icons.svg(name, o) : '');
  // A subject's cover colour: its token (--cover-<key>, tokens.css), else a hex colour from the catalog, else the cover.
  const coverOf = s => {
    const k = String((s && s.key) || ''), c = String((s && s.color) || ''), fb = COLOR_RE.test(c) ? c : 'var(--cover)';
    return SUBJ_KEY_RE.test(k) ? 'var(--cover-' + k + ',' + fb + ')' : fb;
  };
  // An activity label without its leading emoji (the manifest rows start with one).
  const plainLabel = l => { const w = String(l).trim().split(/\s+/); return PICTO_RE.test(w[0] || '') ? w.slice(1).join(' ') : String(l).trim(); };
  // «Κεφάλαιο 2» becomes «Κεφ. 2» where room is short; other chapter labels stay as they are.
  const chShort = ch => String(ch || '').replace(/^Κεφάλαιο(?=\s)/, 'Κεφ.');
  // Markup that was set from this exact string is not set again, so focus and scroll inside it survive a render.
  const htmlSet = new WeakMap();
  function setHTML(host, html) { if (htmlSet.get(host) === html) return; host.innerHTML = html; htmlSet.set(host, html); }

  // Build-time manifest (manifest.js, window.NOOS_MANIFEST) for a page never opened on this device. Checked like a stored
  // one (rewards.js MANIFEST_T, not exposed): a field of the wrong type is dropped, rows default to []. Missing file: null.
  const ROW_TYPES = ['hit', 'list', 'boss'], ROW_KEY_RE = /^[\w-]{1,64}$/, KID_RE = /^[\w-]{1,32}$/;
  const isStr = x => typeof x === 'string';
  const rowOk = r => Array.isArray(r) && r.length === 3 && r.every(isStr) && ROW_KEY_RE.test(r[0]) && ROW_TYPES.includes(r[2]);
  const GEN_T = { file: f => isStr(f) && FILE_RE.test(f), kid: k => isStr(k) && KID_RE.test(k), title: t => isStr(t) && t.length <= 200,
    rows: rs => Array.isArray(rs) && rs.every(rowOk) };
  function generated(id) {
    const all = window.NOOS_MANIFEST, v = own(all, id) ? all[id] : null;
    if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
    const out = { rows: [] };
    for (const f of Object.keys(GEN_T)) if (own(v, f) && GEN_T[f](v[f])) out[f] = v[f];
    return out;
  }

  // Per-render reads: manifests once, each progress store and kid store at most once.
  // man(id): the device manifest, else the build-time one; opened(id): the device has a manifest (the page was opened here);
  // test(kid, id): the effective test date (Rewards.testDateFor: the device date, else the plan's `test`).
  function context(rw) {
    const ms = rw.manifests(), progs = new Map(), kids = new Map();
    return {
      rw, ms, day: rw.dayKey(new Date()),
      man: id => (own(ms, id) ? ms[id] : generated(id)),
      opened: id => own(ms, id),
      prog: id => { if (!progs.has(id)) progs.set(id, rw.load('progress_' + id)); return progs.get(id); },
      test: (kid, id) => { if (!kids.has(kid)) kids.set(kid, rw.kidStore(kid)); return rw.testDateFor(kid, id, kids.get(kid)); },
    };
  }

  // The learning path as the hub can know it (G2; G3: the same function as the daily mission, Rewards.rowsLevel): the guard
  // rails alone (the level the page stored, `_path.open`, raised on every page refresh; progress; a test date within
  // UNLOCK_DAYS; the parent's open all; old-version progress) with the page described from its manifest rows. No gate
  // condition is stepped through (a page has games without a row and a card count the rows do not tell), so the level is
  // never above the page's own. Limit: a page whose gate was met but whose level was never stored reads lower here, so the
  // hub suggests an earlier step than the page would, never a locked one.
  // -1 when nothing is known (no rows, or no Rewards.rowsLevel): the caller then says nothing about an activity.
  const rowStep = key => (key === 'cards' ? 1 : key === 'quiz' || key === 'tf' ? 3 : key === '_boss' ? 4 : 2);
  function pathLevel(rw, rows, progress, day, testDate) {
    if (!rw || typeof rw.rowsLevel !== 'function' || !Array.isArray(rows) || !rows.length) return -1;
    return rw.rowsLevel(rows, progress || {}, day, testDate || null);
  }
  // The sentence for the open step at `level` (0 to 3) of a page with these rows; the neutral one when the page has no such step.
  function stepSay(level, rows) {
    const keys = (Array.isArray(rows) ? rows : []).map(r => r[0]);
    if (level === 0) return TXT.stepTry[0];
    if (level === 1 && keys.includes('cards')) return TXT.stepTry[1];
    if (level === 2 && keys.some(k => k.charAt(0) !== '_' && rowStep(k) === 2)) return TXT.stepTry[2];
    if (level === 3 && keys.includes('quiz')) return TXT.stepTry[3];
    if (level === 3 && keys.includes('tf')) return TXT.stepTry[4];
    return TXT.stepAny;
  }
  // A page's path level in a render: its rows (device or build-time manifest), its stored progress, its test date.
  const levelOf = (c, kidKey, id) => { const m = c.man(id); return pathLevel(c.rw, m && m.rows, c.prog(id), c.day, c.test(kidKey, id)); };

  const maxStars = (rw, rows) => rw.countedRows(rows).length * 3 + rows.filter(r => r[2] === 'boss').length * 3;

  // A page's stars and star maximum (0 when no rows are known: no device and no build-time manifest).
  function pageStat(c, id) {
    const m = c.man(id), rows = m && m.rows.length ? m.rows : null;
    return rows ? { stars: c.rw.pageStars(c.prog(id) || {}, rows), max: maxStars(c.rw, rows) } : { stars: 0, max: 0 };
  }
  // Stars over the page maximum (0..1); null when the page was never played on this device (Rewards.pagePct null).
  function pageScore(c, id) {
    const prog = c.prog(id), m = c.man(id), rows = m && m.rows.length ? m.rows : null, p = c.rw.pagePct(prog, rows);
    if (p === null) return null;
    if (!rows) return p;
    const max = maxStars(c.rw, rows);
    return max ? c.rw.pageStars(prog || {}, rows) / max : 0;
  }

  // A drawn ratio (D6): optional star icon, «n / max» in ink, then a bar. `label` names it for screen readers.
  function ratio(n, max, cls, star, label) {
    const pct = max ? Math.round(Math.max(0, Math.min(1, n / max)) * 100) : 0;
    return '<span class="hub-ratio' + (cls ? ' ' + cls : '') + '" role="img" aria-label="' + esc(label || TXT.starsOf(n, max)) + '">'
      + (star ? ico('star', { size: 16, cls: 'hub-star' }) : '') + '<b class="hub-num">' + esc(n + ' / ' + max) + '</b>'
      + '<span class="hub-bar" aria-hidden="true"><i style="width:' + pct + '%"></i></span></span>';
  }
  // The test countdown wording of the chapter page banner (RewardsUI.TXT); null without it.
  function testText(n) {
    const ui = UI(), T = ui && ui.TXT;
    if (!T || n === null || n === undefined) return null;
    return n === 0 ? T.testToday : n === 1 ? T.testTomorrow : T.testIn(n);
  }

  // A catalog subject's units in catalog order: Map unit -> [page, ...]. A page's unit is its `unit` when that is a valid
  // page id, else its own id (as Rewards.planSubjects reads it).
  function catUnits(s) {
    const out = new Map();
    for (const p of s && Array.isArray(s.pages) ? s.pages : []) {
      if (!p || !ID_RE.test(String(p.id))) continue;
      const u = isStr(p.unit) && ID_RE.test(p.unit) ? p.unit : String(p.id);
      if (!out.has(u)) out.set(u, []);
      out.get(u).push(p);
    }
    return out;
  }
  const baseOf = (u, pages) => pages.find(p => String(p.id) === u) || pages[0];
  // A unit's state in a kidSubjects entry: the state of its first page; '' for a subject without a schedule.
  const unitState = (e, pages) => (e && e.active && own(e.states, String(pages[0].id)) ? e.states[String(pages[0].id)] : '');
  const entryOf = (ps, s) => (ps && ps.subjects && own(ps.subjects, s.key) ? ps.subjects[s.key] : null);

  /* ---------- shell: tabs (bottom bar or rail), top bar, one block per kid in each panel ---------- */
  const TABS = ['today', 'books', 'awards', 'parent'];
  const tabEl = t => document.getElementById('tab' + t.charAt(0).toUpperCase() + t.slice(1));
  const panelEl = t => document.getElementById('panel' + t.charAt(0).toUpperCase() + t.slice(1));
  let tab = 'today';
  let shellDone = false;
  function shell() {
    if (shellDone) return;
    shellDone = true;
    document.querySelectorAll('[data-icon]').forEach(e => { e.innerHTML = ico(e.dataset.icon, { size: e.dataset.size ? Number(e.dataset.size) : 24 }); });
    for (const t of TABS) {
      const b = tabEl(t);
      if (!b) continue;
      b.addEventListener('click', () => selectTab(t, false));
      b.addEventListener('keydown', tabKey);
    }
    const aw = panelEl('awards');
    if (aw) {
      const j = mk('section', 'hub-card hub-jarc'); j.id = 'rwJar'; j.dataset.block = 'jar'; aw.appendChild(j);
      aw.addEventListener('click', moreClick);
    }
    if (!famMode()) blocks(catKids());   // round 3: a block per catalog track from the start
    document.addEventListener('pointerdown', e => { const m = document.getElementById('hubWhoMenu'); if (m && !m.hidden && !e.target.closest('#hubWho')) whoMenu(false); });
    // Tab out of the open list closes it (a focus that goes nowhere, as a tap on the page in Safari, is the pointerdown's)
    const wh = document.getElementById('hubWho');
    if (wh) wh.addEventListener('focusout', e => { if (e.relatedTarget && !wh.contains(e.relatedTarget)) whoMenu(false); });
  }
  // One block per view in «Σήμερα», «Τετράδια» and «Βραβεία», made when first needed (a family's children one by one, as
  // each becomes active), in the order made, before the family jar.
  const PARTS = { today: 'today', books: 'books', awards: 'awards' };
  function blocks(list) {
    for (const [t, cls] of Object.entries(PARTS)) {
      const p = panelEl(t);
      if (!p) continue;
      for (const k of list) {
        const id = bidOf(k);
        if ([...p.querySelectorAll('.hub-kid[data-kid]')].some(e => e.dataset.kid === id)) continue;
        const d = mk('div', 'hub-kid ' + cls);
        d.dataset.kid = id;
        if (t === 'awards') {
          const lvl = mk('section', 'hub-lvl'), al = mk('div', 'hub-album'), bw = mk('div', 'hub-badges');
          lvl.dataset.rw = 'lvl'; lvl.dataset.block = 'level';
          al.dataset.rw = 'album'; al.dataset.block = 'album';
          bw.dataset.rw = 'badges'; bw.dataset.block = 'badges';
          d.append(lvl, al, bw);
        }
        const jar = t === 'awards' ? document.getElementById('rwJar') : null;
        if (jar && jar.parentElement === p) p.insertBefore(d, jar); else p.appendChild(d);
      }
    }
  }
  // Tab keys: arrows move and select (left/right on the bottom bar, up/down on the rail; both work everywhere), Home, End.
  function tabKey(e) {
    const i = TABS.indexOf(tab), n = TABS.length;
    const to = { ArrowRight: i + 1, ArrowDown: i + 1, ArrowLeft: i - 1 + n, ArrowUp: i - 1 + n, Home: 0, End: n - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    selectTab(TABS[to % n], true);
  }
  // Leaving «Γονιός» closes the parent area, so the next visit needs the hold again.
  function selectTab(t, focus) {
    if (!TABS.includes(t)) return;
    const was = tab;
    tab = t;
    for (const x of TABS) {
      const b = tabEl(x), p = panelEl(x), on = x === t;
      if (b) { b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; }
      if (p) p.hidden = !on;
    }
    const main = document.getElementById('hubMain');
    if (main) main.dataset.tab = t;
    if (focus && tabEl(t)) tabEl(t).focus();
    if (was !== t) { try { window.scrollTo(0, 0); } catch (e) { /* no layout */ } }
    if (was === 'parent' && t !== 'parent' && pState.open) { pState.open = false; pChild = null; planMsgs.clear(); planLines.clear(); render(); }
    // «Για τον γονιό» of «Ποιος παίζει;» showed «Γονιός» with no child chosen: any other tab brings the question back
    if (t !== 'parent' && pPeek) { pPeek = false; render(); }
  }

  /* ---------- who is playing: the child chip in the top bar, «Ποιος παίζει;», the choice kept on this device ---------- */
  // Anonymous (round 3): the shown track in noos_who (never a noos_kid_* key: rewards.js KEY_RE treats those as a kid's
  // reward store in backup and merge). Family (round 4): the active child, noos_active, kept by engine/store.js.
  const WHO_KEY = 'noos_who';
  const sGet = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const sSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* blocked storage: the choice lasts for this page only */ } };
  const sDel = k => { try { localStorage.removeItem(k); } catch (e) { /* nothing stored */ } };
  let who = sGet(WHO_KEY);   // in memory too, so the choice holds for this page when storage is blocked
  let pPeek = false;         // «Για τον γονιό» was tapped on «Ποιος παίζει;»: «Γονιός» shows with no child chosen
  // The view shown: family, the active child's (null while none is chosen); anonymous, the stored track while it is a
  // catalog track, else the first.
  function curView() {
    if (famMode()) return activeView();
    const ks = catKids();
    return ks.find(k => k.key === who) || ks[0] || null;
  }
  // Family mode: the routing child again at each render (another tab may have chosen). engine/store.js keeps a stored
  // child, takes the first child when noos_active names none of the family's (and stores it), and the only child when the
  // family has one; with two children and none chosen on this device there is none: «Ποιος παίζει;» asks.
  function pinActive() { if (famMode()) NSt().repin(); }
  const pickDue = () => famMode() && !staleNow() && !NSt().active() && NSt().children().length > 1;
  const initial = k => String(k.grade || k.key).trim().split(/\s+/)[0];
  // The switch's entries {id, face, name, sub}: the family's children, or the catalog tracks (anonymous, as round 3).
  function whoList() {
    if (famMode()) return NSt().children().map(ch => ({ id: ch.id, face: avatar(ch, 'sm'), name: ch.name, sub: trackName(ch.track) }));
    return catKids().map(k => ({ id: String(k.key), face: '<span class="hub-av" aria-hidden="true">' + esc(initial(k)) + '</span>', name: String(k.grade || k.key), sub: '' }));
  }
  function whoMenu(open) {
    const b = document.getElementById('hubWhoBtn'), m = document.getElementById('hubWhoMenu');
    if (!b || !m) return;
    m.hidden = !open;
    b.setAttribute('aria-expanded', String(open));
  }
  function whoOpen() {
    const m = document.getElementById('hubWhoMenu');
    whoMenu(true);
    const on = m && (m.querySelector('[aria-pressed="true"]') || m.querySelector('button'));
    if (on) on.focus();
  }
  // Family: the chosen child becomes active (engine/store.js writes noos_active and moves this page's pin), then everything
  // renders at once for that child. Anonymous: the track, as round 3.
  function choose(id) {
    if (famMode()) { if (!NSt().setActive(id)) return; pPeek = false; }
    else { who = id; sSet(WHO_KEY, id); }
    whoMenu(false);
    render();
    const b = document.getElementById('hubWhoBtn');
    if (b) b.focus();
  }
  // In the open list: Escape closes it (focus back on the chip), arrows, Home and End move between the entries.
  function menuKey(e) {
    const b = document.getElementById('hubWhoBtn'), m = document.getElementById('hubWhoMenu');
    if (!b || !m) return;
    if (e.key === 'Escape') { e.preventDefault(); whoMenu(false); b.focus(); return; }
    const os = [...m.querySelectorAll('button[data-kid]')], n = os.length, i = os.indexOf(document.activeElement);
    const to = { ArrowDown: i + 1, ArrowRight: i + 1, ArrowUp: i - 1, ArrowLeft: i - 1, Home: 0, End: n - 1 }[e.key];
    if (to === undefined || !n) return;
    e.preventDefault();
    os[(to + n) % n].focus();
  }
  // The top bar's child. One entry (one child, or one catalog track): a plain label. Two: a chip that opens the list
  // (mockup 05). A family with no child chosen yet (only after «Για τον γονιό» of «Ποιος παίζει;»): a button back to it.
  function whoView(v) {
    const host = document.getElementById('hubWho');
    if (!host) return;
    const fam = famMode(), list = whoList(), sig = JSON.stringify([fam, !!v, list]);
    if (!v) {
      if (host.dataset.sig === sig) return;
      host.textContent = ''; host.dataset.sig = sig; htmlSet.delete(host);
      if (fam && list.length > 1) {
        const ask = mk('button', 'hub-whob hub-whoask');
        ask.type = 'button'; ask.id = 'hubWhoAsk';
        ask.innerHTML = '<span class="hub-whot">' + esc(TXT.whoMenu) + '</span>';
        ask.onclick = () => selectTab('today', false);   // leaves «Γονιός»: the question comes back
        host.appendChild(ask);
      }
      return;
    }
    const me = list.find(x => x.id === bidOf(v)) || { face: '', name: nameOf(v) };
    const face = me.face + '<span class="hub-whot">' + esc(me.name) + '</span>';
    if (list.length < 2) { host.dataset.sig = ''; setHTML(host, '<div class="hub-whob single' + (fam ? ' fam' : '') + '">' + face + '</div>'); return; }
    let b = document.getElementById('hubWhoBtn');
    if (!b || host.dataset.sig !== sig) {
      host.textContent = ''; host.dataset.sig = sig; htmlSet.delete(host);
      b = mk('button', 'hub-whob' + (fam ? ' fam' : ''));
      b.type = 'button'; b.id = 'hubWhoBtn';
      b.setAttribute('aria-expanded', 'false'); b.setAttribute('aria-controls', 'hubWhoMenu');
      b.onclick = () => { const m = document.getElementById('hubWhoMenu'); if (m && m.hidden) whoOpen(); else whoMenu(false); };
      const m = mk('div', 'hub-whomenu' + (fam ? ' fam' : ''));
      m.id = 'hubWhoMenu'; m.hidden = true;
      m.setAttribute('role', 'group'); m.setAttribute('aria-label', TXT.whoMenu);
      if (fam) { const h = mk('p', 'hub-whoh', TXT.whoMenu); h.setAttribute('aria-hidden', 'true'); m.appendChild(h); }
      for (const x of list) {
        const o = mk('button', 'hub-whoo');
        o.type = 'button'; o.dataset.kid = x.id;
        o.innerHTML = x.face + (x.sub ? '<span class="hub-whon"><b>' + esc(x.name) + '</b><small>' + esc(x.sub) + '</small></span>' : '<span>' + esc(x.name) + '</span>')
          + ico('tick', { size: 20, cls: 'hub-whotick' });
        o.onclick = () => choose(x.id);
        m.appendChild(o);
      }
      m.addEventListener('keydown', menuKey);
      b.addEventListener('keydown', e => {
        if (e.key === 'Escape') whoMenu(false);
        else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); whoOpen(); }
      });
      host.append(b, m);
    }
    const html = face + ico('chevron-down', { size: 16, cls: 'hub-whov' });
    if (htmlSet.get(b) !== html) { b.innerHTML = html; htmlSet.set(b, html); }
    b.setAttribute('aria-label', TXT.whoNow(me.name));
    document.querySelectorAll('#hubWhoMenu button[data-kid]').forEach(o => o.setAttribute('aria-pressed', String(o.dataset.kid === bidOf(v))));
  }
  // «Ποιος παίζει;» (mockup 04): the owl, the label, one large card per child (avatar, name, class), the hint, and «Για τον
  // γονιό», which opens «Γονιός» with its parent entry (the 2 s hold; W8 puts the PIN in front of it). It covers the hub
  // (rewards.css), takes the focus on its heading when it appears and gives the page its title while shown.
  let pickOn = false, pickTitle = null;
  function pickHTML(kids) {
    return '<div class="hub-pickin"><span class="hub-pickowl" aria-hidden="true">' + ico('mascot-owl', { size: 128 }) + '</span>'
      + '<div class="hub-picklab"><h1 id="hubPickH" tabindex="-1">' + esc(TXT.whoMenu) + '</h1></div><div class="hub-pickkids">'
      + kids.map(ch => '<button type="button" class="hub-pickkid" data-child="' + esc(ch.id) + '">' + avatar(ch, 'lg')
        + '<span class="hub-pickn">' + esc(ch.name) + '</span><span class="hub-pickg">' + esc(trackName(ch.track)) + '</span></button>').join('')
      + '</div><p class="hub-pickhint">' + esc(TXT.pickHint) + '</p><button type="button" class="hub-pickpar" data-parent="1">'
      + ico('lock', { size: 18 }) + '<span>' + esc(TXT.pGate) + '</span></button></div>';
  }
  function pickClick(e) {
    const t = e.target && e.target.closest ? e.target.closest('button') : null;
    if (!t) return;
    if (t.dataset.child) { choose(t.dataset.child); return; }
    if (!t.dataset.parent) return;
    // round 4 (W8): the PIN in front of «Για τον γονιό» (over the question; cancelled, the focus goes back to this button);
    // the right PIN opens «Γονιός» with the parent area open, no child chosen for the hub
    pinGate(() => { pPeek = true; selectTab('parent', false); });
  }
  function pickView(on) {
    let host = document.getElementById('hubPick');
    if (!host && !on) return;
    if (!host) {
      host = mk('section', 'hub-pick');
      host.id = 'hubPick'; host.hidden = true;
      host.setAttribute('aria-labelledby', 'hubPickH');
      host.addEventListener('click', pickClick);
      document.body.appendChild(host);
    }
    if (on) setHTML(host, pickHTML(NSt().children()));
    const was = pickOn;
    pickOn = on;
    host.hidden = !on;
    document.body.classList.toggle('hub-pickon', on);
    if (on === was) return;
    if (on) { pickTitle = document.title; document.title = TXT.whoMenu; const h = document.getElementById('hubPickH'); if (h) h.focus(); }
    else if (pickTitle !== null) { document.title = pickTitle; pickTitle = null; }
  }
  // The streak (with the week's freeze in its label) and the kid's stars; nothing while no child is shown.
  function chips(c, kid) {
    const host = document.getElementById('hubChips');
    if (!host) return;
    if (!kid) { setHTML(host, ''); return; }
    const rw = c.rw, ks = rw.kidStore(kid), st = rw.streak(ks, c.day), froze = own(ks.freezes, rw.isoWeek(c.day)), stars = rw.kidStars(kid);
    const tip = TXT.streakTip(st.count) + (froze ? '. ' + TXT.freezeTip : '');
    setHTML(host, '<span class="hub-chip hub-streak' + (st.count ? '' : ' zero') + (froze ? ' froze' : '') + '" role="img" aria-label="' + esc(tip) + '" title="' + esc(tip) + '">'
      + ico('flame', { size: 16 }) + '<b>' + esc(st.count) + '</b></span>'
      + '<span class="hub-chip hub-stars" role="img" aria-label="' + esc(TXT.starsChip(stars)) + '">' + ico('star', { size: 16 }) + '<b>' + esc(stars) + '</b></span>');
  }
  function showKid(kid) {
    document.querySelectorAll('.hub-kid[data-kid]').forEach(e => { e.hidden = e.dataset.kid !== kid; });
  }

  /* ---------- «Σήμερα»: the daily mission, the notebooks, «Επανάληψη» ---------- */
  // The mission's items, as the round 2 quest card listed them: the quest's tasks (Rewards.ensureQuest and questStatus) and,
  // with fewer than 3, catalog pages never opened on this device («Άνοιξε νέο κεφάλαιο»). With any subject on a schedule the
  // tasks follow it: a page of a current unit never opened here still gives tasks from its build-time manifest, and the
  // suggestions take pages of current units, then of done units, then of subjects without a schedule (each in catalog
  // order); never a page of an upcoming or hidden unit, nor a page that already has a task.
  function questModel(k, c, ps) {
    const rw = c.rw, extra = {};
    if (ps.active) for (const id of Object.keys(ps.states)) {
      if (ps.states[id] !== 'current') continue;
      const m = c.opened(id) ? null : c.man(id);
      if (m) extra[id] = m;
    }
    let pages = pagesOf(k);
    if (ps.active) {   // a stable sort: catalog order inside each rank
      const rank = id => (ps.states[id] === 'current' ? 0 : ps.states[id] === 'done' ? 1 : own(ps.states, id) ? -1 : 2);
      pages = pages.filter(x => rank(String(x.p.id)) >= 0).sort((a, b) => rank(String(a.p.id)) - rank(String(b.p.id)));
    }
    let st = { tasks: [], allDone: false };
    rw.usePlan(window.PLAN, window.CATALOG);   // ensureQuest then reads the plan, the catalog and the kid store's `unlocked` itself
    const q = rw.ensureQuest(k.key, c.day, { extra });   // an empty quest is rebuilt once the kid has a manifest (questFor)
    if (q && Array.isArray(q.tasks)) {
      const lens = {};
      for (const t of q.tasks) {
        if (!t || t.type === 'hit') continue;
        const p = c.prog(String(t.pageId)) || {}, rec = own(p, t.key) ? p[t.key] : null;
        lens[t.pageId + ':' + t.key] = rec && Array.isArray(rec.list) ? rec.list.length : 0;
      }
      st = rw.questStatus(rw.kidStore(k.key), c.day, lens);
    }
    const items = st.tasks.map(t => {
      const target = Number(t.target) || 0;
      return { kind: 'task', done: !!t.done, id: String(t.pageId), file: href(t.file), type: t.type, key: String(t.key),
        label: typeof t.label === 'string' ? t.label : String(t.key), target, count: Math.min(Number(t.count) || 0, target) };
    });
    const tasked = new Set(st.tasks.map(t => String(t.pageId)));
    for (const { p } of pages) {
      if (items.length >= 3) break;
      const link = href(p.file);
      if (!link || c.opened(p.id) || (ps.active && tasked.has(String(p.id)))) continue;
      items.push({ kind: 'new', done: false, id: String(p.id), file: link });
    }
    // G3: no task and no page left to open (a mission takes only open activities): the first page, in the same order, whose
    // next step is its summary (pathLevel 0), for «Συνέχισε» and questRead
    let read = null;
    if (!items.length) for (const { p } of pages) {
      const link = href(p.file);
      if (link && levelOf(c, k.key, String(p.id)) === 0) { read = { id: String(p.id), file: link }; break; }
    }
    return { items, allDone: st.allDone, read };
  }
  // Where a page sits, in words: «Φυσική, Κεφάλαιο 2: Μίγματα» (the manifest title for a page outside the catalog).
  function whereOf(k, c, id) {
    const x = pagesOf(k).find(y => String(y.p.id) === id);
    if (x) return String(x.s.name || x.s.key) + ', ' + (x.p.ch ? String(x.p.ch) + ': ' : '') + String(x.p.title || id);
    const m = c.man(id);
    return m && isStr(m.title) ? m.title : '';
  }
  function sayOf(it, where) {
    if (it.kind === 'new') return TXT.sayNew(where);
    const l = plainLabel(it.label);
    const what = it.type === 'hit' ? TXT.sayHit(l, it.target) : it.key === 'cards' && it.target > 1 ? TXT.sayCards(it.target) : TXT.sayList(l);
    return (where ? where + '. ' : '') + what;
  }
  // One notebook per subject: the unit of the first unfinished page among its current units (the class unit and any
  // unlocked on the device), else its last current unit; without a schedule, the first unit. It opens that unfinished page,
  // else the unit's first unfinished page, else its first page; it shows the unit's stars over their maximum.
  function notebooks(k, c, ps, score) {
    const out = [];
    for (const s of subsOf(k)) {
      const units = catUnits(s), e = entryOf(ps, s);
      if (!units.size) continue;
      let unit = units.keys().next().value, go = null;
      if (e && e.active) {
        const cur = [...units.keys()].filter(u => unitState(e, units.get(u)) === 'current');
        go = cur.flatMap(u => units.get(u)).find(p => !(score(String(p.id)) >= 1)) || null;
        if (go) unit = cur.find(u => units.get(u).includes(go));
        else if (cur.length) unit = cur[cur.length - 1];
      }
      const pages = units.get(unit), base = baseOf(unit, pages);
      if (!go) go = pages.find(p => !(score(String(p.id)) >= 1)) || pages[0];
      let stars = 0, max = 0;
      for (const p of pages) { const st = pageStat(c, String(p.id)); stars += st.stars; max += st.max; }
      out.push({ s, unit, link: href(go.file), base, stars, max });
    }
    return out;
  }
  function notebookHTML(nb) {
    const tag = nb.link ? 'a' : 'div', s = nb.s;
    return '<' + tag + ' class="hub-nb"' + (nb.link ? ' href="' + esc(nb.link) + '"' : '') + ' data-subj="' + esc(s.key) + '" data-unit="' + esc(nb.unit)
      + '" style="--subj:' + esc(coverOf(s)) + '"><span class="hub-nbl"><b class="hub-nbs">' + esc(s.name || s.key) + '</b>'
      + (nb.base.ch ? '<span class="hub-nbc">' + esc(chShort(nb.base.ch)) + '</span>' : '')
      + '<span class="hub-nbt" aria-hidden="true" data-full="' + esc(nb.base.title || nb.unit) + '">' + esc(nb.base.title || nb.unit) + '</span>'
      + '<span class="hub-sr">' + esc(nb.base.title || nb.unit) + '</span></span>'
      + (nb.max ? ratio(nb.stars, nb.max, 'hub-nbr', true) : '') + '</' + tag + '>';
  }
  // P3: a notebook title longer than its three lines ends after its last whole word that fits, then «…» (the CSS clamp alone
  // cuts inside a word). Fitted again whenever the notebook row changes size (shown, resized): the row's size does not depend
  // on the titles, so fitting never triggers itself. Screen readers read the full title from the label's hidden copy.
  function fitTitles(grid) {
    for (const el of grid.querySelectorAll('.hub-nbt[data-full]')) {
      const words = el.dataset.full.split(/\s+/);
      el.textContent = el.dataset.full;
      while (words.length > 1 && el.scrollHeight > el.clientHeight + 1) { words.pop(); el.textContent = words.join(' ') + '…'; }
    }
  }
  const nbFit = typeof ResizeObserver === 'function' ? new ResizeObserver(es => { for (const e of es) fitTitles(e.target); }) : null;
  let nbFonts = false;   // the self-hosted font arriving after the first fit changes the widths: fit again then
  function nbObserve(host) {
    if (!nbFit) return;
    for (const g of host.querySelectorAll('.hub-nbgrid')) nbFit.observe(g);
    if (nbFonts || !document.fonts || typeof document.fonts.addEventListener !== 'function') return;
    nbFonts = true;
    document.fonts.addEventListener('loadingdone', () => { for (const g of document.querySelectorAll('.hub-nbgrid')) fitTitles(g); });
  }
  // «Επανάληψη»: the weakest done unit (the unit of the first page of subjectBlocks' review, weakest first), with its stars
  // and its weakest activity (the counted row with the lowest value; never played first).
  function reviewRow(k, c, ps, score) {
    const b = subjectBlocks(ps, k, score), id = b.review[0];
    if (!id) return '';
    for (const s of subsOf(k)) {
      for (const [u, pages] of catUnits(s)) {
        const pg = pages.find(p => String(p.id) === id);
        if (!pg) continue;
        const base = baseOf(u, pages);
        let stars = 0, max = 0;
        for (const p of pages) { const st = pageStat(c, String(p.id)); stars += st.stars; max += st.max; }
        const m = c.man(id), prog = c.prog(id) || {}, lv = levelOf(c, k.key, id);
        let weak = null, low = Infinity;
        for (const [key, label, type] of m && m.rows.length ? c.rw.countedRows(m.rows) : []) {
          if (lv >= 0 && rowStep(key) > lv) continue;   // never an activity the learning path still locks (G2)
          const v = c.rw.rowValue(own(prog, key) ? prog[key] : null, type), val = v === null ? -1 : v;
          if (val < low) { low = val; weak = label; }
        }
        const sub = String(s.name || s.key) + (base.ch ? ', ' + chShort(base.ch) : '') + (weak !== null ? '. ' + TXT.weakest(plainLabel(weak)) : '');
        const link = href(pg.file), tag = link ? 'a' : 'div';
        return '<' + tag + ' class="hub-rev" data-unit="' + esc(u) + '" data-id="' + esc(id) + '"' + (link ? ' href="' + esc(link) + '"' : '')
          + '><span class="hub-revx"><b class="hub-revt">' + esc(base.title || u) + '</b><span class="hub-revd">' + esc(sub) + '</span></span>'
          + (max ? ratio(stars, max, 'hub-revr', true) : '') + '</' + tag + '>';
      }
    }
    return '';
  }
  // The nearest test date (Rewards.testDateFor, today or later) of a page the kid can open from «Τετράδια» (not of an
  // upcoming or hidden unit); the earlier page in catalog order on a tie. The boss nudge follows the page rule (the page
  // has a boss row and is below its maximum stars) and shows only while the boss is open (pathLevel 4).
  function testRow(k, c, ps) {
    let best = null;
    for (const { p, s } of pagesOf(k)) {
      const id = String(p.id), st = ps && own(ps.states, id) ? ps.states[id] : '';
      if (st === 'upcoming' || st === 'hidden' || !href(p.file)) continue;
      const d = c.test(k.key, id), n = d ? c.rw.daysUntil(c.day, d) : null;
      if (n !== null && (!best || n < best.n)) best = { n, p, s };
    }
    const t = best && testText(best.n);
    if (!t) return '';
    const id = String(best.p.id), m = c.man(id), rows = m && m.rows.length ? m.rows : null;
    const boss = rows && rows.some(r => r[2] === 'boss') && c.rw.pageStars(c.prog(id) || {}, rows) < maxStars(c.rw, rows);
    // the boss nudge only while the learning path has the boss open; else the step it has open (G2)
    const lv = boss ? levelOf(c, k.key, id) : -1, say = !boss ? String(best.p.title || '') : lv >= 4 ? TXT.bossTry : stepSay(lv, rows);
    const sub = String(best.s.name || best.s.key) + (best.p.ch ? ', ' + chShort(best.p.ch) : '') + '. ' + say;
    return '<a class="hub-rev hub-test' + (best.n <= 1 ? ' soon' : '') + '" href="' + esc(href(best.p.file)) + '" data-id="' + esc(id) + '">'
      + '<span class="hub-revx"><b class="hub-revt">' + esc(t) + '</b><span class="hub-revd">' + esc(sub) + '</span></span>'
      + ico('chevron-right', { size: 20, cls: 'hub-chev' }) + '</a>';
  }
  function todayView(k, c, ps, score) {
    const host = document.querySelector('#panelToday .hub-kid[data-kid="' + bidOf(k) + '"]');
    if (!host) return;
    const q = questModel(k, c, ps), nbs = notebooks(k, c, ps, score), n = q.items.length;
    const next = q.items.find(it => !it.done) || null;
    const rd = !q.allDone && !next && q.read ? whereOf(k, c, q.read.id) : null;
    let say = q.allDone ? TXT.sayDone : next ? sayOf(next, whereOf(k, c, next.id)) : q.read ? (rd ? rd + '. ' : '') + TXT.questRead : TXT.questEmpty, mini = '';
    // a task on an activity the learning path still locks: the open step of its page instead (G2), no count
    const lv = !q.allDone && next && next.kind === 'task' ? levelOf(c, k.key, next.id) : -1, shut = lv >= 0 && rowStep(next.key) > lv;
    if (shut) { const w = whereOf(k, c, next.id), m = c.man(next.id); say = (w ? w + '. ' : '') + stepSay(lv, m && m.rows); }
    if (!shut && !q.allDone && next && next.kind === 'task' && next.target > 1) mini = ratio(next.count, next.target, 'hub-mini', false, TXT.countOf(next.count, next.target));
    const goLink = (next && next.file) || (!q.allDone && q.read && q.read.file) || (nbs.find(x => x.link) || {}).link || null;
    let trail = '';
    if (n) {
      let seen = false, prevDone = false;
      const parts = q.items.map((it, i) => {
        const cls = it.done ? 'done' : seen ? 'later' : (seen = true, 'next');
        const link = i ? '<span class="hub-link' + (prevDone ? ' on' : '') + '" aria-hidden="true"></span>' : '';
        prevDone = it.done;
        return link + '<span class="hub-step ' + cls + '" data-kind="' + it.kind + '"' + (it.file ? ' data-href="' + esc(it.file) + '"' : '')
          + ' aria-hidden="true">' + (it.done ? ico('star', { size: 18 }) : String(i + 1)) + '</span>';
      });
      const done = q.items.filter(it => it.done).length;
      trail = '<div class="hub-trail" role="img" aria-label="' + esc(TXT.trail(done, n, q.allDone)) + '">' + parts.join('')
        + '<span class="hub-link' + (prevDone ? ' on' : '') + '" aria-hidden="true"></span><span class="hub-gift' + (q.allDone ? ' got' : '') + '" aria-hidden="true">'
        + ico('gift', { size: 22 }) + '</span></div>';
    }
    const go = goLink ? '<a class="hub-go" href="' + esc(goLink) + '">' + ico('play', { size: 20 }) + '<span>' + esc(TXT.go) + '</span></a>'
      : '<span class="hub-go off" aria-disabled="true">' + ico('play', { size: 20 }) + '<span>' + esc(TXT.go) + '</span></span>';
    const hid = 'hubTodayH_' + bidOf(k), nid = 'hubBooksH_' + bidOf(k), rid = 'hubRevH_' + bidOf(k);
    const rows = reviewRow(k, c, ps, score) + testRow(k, c, ps);
    if (nbFit) for (const g of host.querySelectorAll('.hub-nbgrid')) nbFit.unobserve(g);
    setHTML(host,'<section class="hub-card hub-todaycard' + (q.allDone ? ' all' : '') + '" aria-labelledby="' + hid + '"><div class="hub-trow"><h2 id="' + hid + '">'
      + esc(TXT.today) + '</h2>' + trail + '</div><div class="hub-say"><p>' + esc(say) + '</p>' + mini + '</div>' + go + '</section>'
      + '<section class="hub-nbs" data-n="' + Math.min(nbs.length, 6) + '" aria-labelledby="' + nid + '"><h2 id="' + nid + '">' + esc(TXT.books) + '</h2><div class="hub-nbgrid">'
      + nbs.map(notebookHTML).join('') + '</div></section>'
      + '<section class="hub-revs" aria-labelledby="' + rid + '"><h2 id="' + rid + '">' + esc(TXT.review) + '</h2>'
      + (rows || '<p class="hub-empty">' + esc(TXT.reviewNone) + '</p>') + '</section>');
    nbObserve(host);
  }

  /* ---------- «Τετράδια»: per subject, its units in catalog order with their state, and each unit's pages ---------- */
  // States as Rewards.kidSubjects gives them: done, current (the class unit and units unlocked on the device), upcoming
  // (named, with a padlock, no page tiles: as the round 2 teaser) and hidden (not drawn). A subject without a schedule shows
  // every unit and page with no state, as before. `c` null (teacher view, no Rewards): titles only, no progress.
  // `top`: the small line of a unit with one page (its chapter and state), drawn above the title (P5)
  function tileHTML(k, p, c, top) {
    const id = String(p.id), link = href(p.file), tag = link ? 'a' : 'div';
    const lv = Array.isArray(p.badge) && isStr(p.badge[1]) ? plainLabel(p.badge[1]) : '';
    let body = (top || '') + '<span class="hub-tl"><span class="hub-tn">' + esc(p.title || id) + '</span>' + (lv ? '<span class="hub-lv">' + esc(lv) + '</span>' : '') + '</span>';
    if (c) {
      const st = pageStat(c, id);
      body += st.max ? ratio(st.stars, st.max, 'hub-tr', true) : '<span class="hub-tns">' + esc(TXT.notStarted) + '</span>';
      const d = c.test(k.key, id), t = testText(d ? c.rw.daysUntil(c.day, d) : null);
      if (t) body += '<span class="hub-tcount">' + ico('test', { size: 16 }) + '<b>' + esc(t) + '</b></span>';
    } else if (p.desc) body += '<span class="hub-tns">' + esc(p.desc) + '</span>';
    return '<' + tag + ' class="tile hub-tile"' + (link ? ' href="' + esc(link) + '"' : '') + ' data-id="' + esc(id) + '">' + body + '</' + tag + '>';
  }
  const STATE_CHIP = { done: ['tick', 'stDone'], current: ['play', 'stCurrent'], upcoming: ['lock', 'stUpcoming'] };
  function booksHTML(k, c, ps) {
    return subsOf(k).map(s => {
      const e = entryOf(ps, s);
      const units = [...catUnits(s)].map(([u, pages]) => {
        const st = unitState(e, pages);
        if (st === 'hidden') return '';
        const base = baseOf(u, pages), chip = STATE_CHIP[st];
        const stHTML = chip ? '<span class="hub-ust">' + ico(chip[0], { size: 16 }) + esc(TXT[chip[1]]) + '</span>' : '';
        // P5: a unit with one page is its tile (no heading that repeats the title); its chapter and state are the tile's small
        // line. An upcoming unit has no tile, so it keeps its heading.
        if (pages.length === 1 && st !== 'upcoming') {
          const top = base.ch || stHTML ? '<span class="hub-tch">' + (base.ch ? '<span>' + esc(base.ch) + '</span>' : '') + stHTML + '</span>' : '';
          return '<div class="hub-unit hub-unit1' + (st ? ' ' + st : '') + '" data-unit="' + esc(u) + '" data-state="' + st + '"><div class="hub-pages">'
            + tileHTML(k, pages[0], c, top) + '</div></div>';
        }
        return '<div class="hub-unit' + (st ? ' ' + st : '') + '" data-unit="' + esc(u) + '" data-state="' + st + '"><div class="hub-uh"><span class="hub-ut">'
          + (base.ch ? '<span class="hub-uch">' + esc(base.ch) + '</span>' : '') + '<b>' + esc(base.title || u) + '</b></span>'
          + stHTML + '</div>'
          + (st === 'upcoming' ? '' : '<div class="hub-pages">' + pages.map(p => tileHTML(k, p, c)).join('') + '</div>') + '</div>';
      }).join('');
      return '<section class="hub-subj" data-subj="' + esc(s.key) + '" style="--subj:' + esc(coverOf(s)) + '"><h2>' + esc(s.name || s.key) + '</h2>' + units + '</section>';
    }).join('');
  }
  function booksView(k, c, ps) {
    const host = document.querySelector('#panelBooks .hub-kid[data-kid="' + bidOf(k) + '"]');
    if (host) setHTML(host, booksHTML(k, c, ps));
  }

  /* ---------- «Βραβεία» (round 3, W6a): level, sticker album, badge wall (per kid); the family jar ----------
     One visual language (brief 4.5): a white card per block, its count drawn as a ratio (bar, then «n / max»); an earned
     sticker or badge is a solid card with its art on a yellow disc, a missing one a dashed grey tile with a padlock. The
     album shows its first row (3 stickers on a phone, 5 or 6 wider), the badge wall its first two rows (4 or 6), earned
     first, and a «Δες όλο ...» button opens the whole set in place (the album grouped by page); the choice is kept per kid
     while the hub is open (rewards.css hides the rest of the first 6 by width). What earns
     a sticker, badge or level comes from engine/rewards.js and is not changed here. */
  const awOpen = new Set();   // 'album:<kid>', 'badges:<kid>': opened in place
  // A drawn ratio for «Βραβεία»: the bar first, then «n / max» in ink (D6, brief 4.5).
  function aRatio(n, max, frac, label) {
    const pct = Math.round(Math.max(0, Math.min(1, frac)) * 100);
    return '<span class="hub-aratio" role="img" aria-label="' + esc(label) + '"><span class="hub-bar" aria-hidden="true"><i style="width:' + pct + '%"></i></span>'
      + '<b class="hub-num">' + esc(n + ' / ' + max) + '</b></span>';
  }
  // The owl of the empty notes: the mark (the owl of the login screen and the icon), so one mascot shows until the art pass
  // (P9). Generic stickers keep the sticker owl (mascot-sticker) on their disc, see stickerHTML.
  const owlDisc = () => '<span class="hub-owl" aria-hidden="true">' + ico('mark', { size: 48 }) + '</span>';
  const emptyHTML = text => '<div class="hub-awempty">' + owlDisc() + '<p>' + esc(text) + '</p></div>';
  function moreHTML(what, kid, open, label) {
    return '<button type="button" class="hub-more" data-more="' + what + '" aria-expanded="' + open + '" aria-controls="hubAw_' + what + '_' + esc(kid) + '">'
      + '<span>' + esc(open ? TXT.less : label) + '</span>' + ico('chevron-down', { size: 20 }) + '</button>';
  }
  // «Δες όλο ...» and «Δείξε λιγότερα»: one listener on the panel; the button is drawn again, so focus goes to the new one.
  function moreClick(e) {
    const b = e.target && e.target.closest ? e.target.closest('[data-more]') : null, box = b && b.closest('.hub-kid[data-kid]');
    if (!box) return;
    const id = b.dataset.more + ':' + box.dataset.kid;
    if (awOpen.has(id)) awOpen.delete(id); else awOpen.add(id);
    render();
    const nb = box.querySelector('[data-more="' + b.dataset.more + '"]');
    if (nb) nb.focus();
  }

  function levelView(sec, k, c) {
    const host = sec.querySelector('[data-rw="lvl"]');
    if (!host) return;
    const rw = c.rw, stars = rw.kidStars(k.key), lv = rw.level(stars), ks = rw.kidStore(k.key);
    const froze = own(ks.freezes, rw.isoWeek(c.day)), up = rw.level(lv.next), hid = 'hubLvlH_' + bidOf(k);
    host.setAttribute('aria-labelledby', hid);
    setHTML(host, '<h2 id="' + esc(hid) + '">' + ico('star', { size: 22, cls: 'hub-star' }) + '<span>' + esc(TXT.level) + '</span></h2>'
      + '<div class="hub-lvrow"><span class="hub-lvno" aria-hidden="true">' + esc(lv.idx + 1) + '</span><span class="hub-lvt"><b class="hub-lvn">'
      + esc(lv.name) + '</b><span class="hub-lvs">' + esc(TXT.levelNo(lv.idx + 1)) + '</span></span></div>'
      + aRatio(stars, lv.next, lv.frac, TXT.levelAria(lv.name, stars, lv.next))
      + '<p class="hub-lvleft">' + esc(TXT.levelLeft(Math.max(1, lv.next - stars), up.name)) + '</p>'
      + (froze ? '<p class="hub-freeze">' + esc(TXT.freezeTip) + '</p>' : ''));
  }

  // The album as data (for tests): per catalog page its stickers, one per counted row plus the boss, as in round 2: a row
  // sticker is earned at 3 stars (best === 3), the gold boss sticker by a won boss. A page with no known rows is sealed.
  // A sticker's art is the emoji its activity label starts with (a placeholder until the art pass, A4), else the owl.
  function albumModel(k, c) {
    let got = 0, all = 0;
    const pages = pagesOf(k).map(({ p, s }) => {
      const id = String(p.id), m = c.man(p.id);
      const page = { id, title: String(p.title || id), sub: [s.name || s.key, chShort(p.ch)].filter(Boolean).join(', '), file: href(p.file),
        cover: coverOf(s), sealed: !m || !m.rows.length, got: 0, stickers: [] };
      if (page.sealed) return page;
      const prog = c.prog(p.id) || {};
      const rows = c.rw.countedRows(m.rows).concat(m.rows.filter(r => r[2] === 'boss'));
      page.stickers = rows.map(([key, label, type]) => {
        const words = String(label).trim().split(/\s+/), first = words[0] || '', hasEmo = PICTO_RE.test(first);
        const boss = type === 'boss', rec = own(prog, key) ? prog[key] : null;
        const on = boss ? !!(rec && rec.won === true) : !!(rec && rec.best === 3);
        if (on) page.got++;
        return { key, page: id, name: hasEmo ? words.slice(1).join(' ') : String(label).trim(), emo: hasEmo ? first : '', boss, on, cover: page.cover };
      });
      got += page.got; all += page.stickers.length;
      return page;
    });
    return { got, all, pages };
  }
  function stickerHTML(st) {
    const art = !st.on ? ico('lock', { size: 24 }) : st.boss ? ico('trophy', { size: 30 })
      : st.emo ? '<span class="hub-emo">' + esc(st.emo) + '</span>' : ico('mascot-sticker', { size: 40 });
    return '<li class="hub-stk ' + (st.on ? 'on' : 'off') + (st.boss ? ' gold' : '') + '" style="--subj:' + esc(st.cover) + '" title="' + esc(st.name) + '">'
      + '<span class="hub-disc" aria-hidden="true">' + art + '</span><span class="hub-stkn">' + esc(st.name) + '</span>'
      + '<span class="hub-sr">' + esc(st.on ? TXT.got : TXT.notYet) + '</span></li>';
  }
  function album(sec, k, c) {
    const host = sec.querySelector('[data-rw="album"]');
    if (!host) return;
    const a = albumModel(k, c), open = awOpen.has('album:' + bidOf(k)), hid = 'hubAlbumH_' + bidOf(k), gid = 'hubAw_album_' + bidOf(k);
    let body;
    if (open) {
      body = '<div class="hub-apgs" id="' + esc(gid) + '">' + a.pages.map(pg => '<section class="hub-apg" style="--subj:' + esc(pg.cover) + '">'
        + '<h3 class="hub-apgh"><span class="hub-apgt"><span>' + esc(pg.title) + '</span><small>' + esc(pg.sub) + '</small></span>'
        + (pg.sealed ? '' : '<b class="hub-num">' + esc(pg.got + ' / ' + pg.stickers.length) + '</b>') + '</h3>'
        + (pg.sealed
          ? (pg.file ? '<a class="hub-seal" href="' + esc(pg.file) + '">' : '<div class="hub-seal">') + ico('lock', { size: 24 }) + '<span>' + esc(TXT.sealed) + '</span>' + (pg.file ? '</a>' : '</div>')
          : '<ul class="hub-grid hub-stks">' + pg.stickers.map(stickerHTML).join('') + '</ul>')
        + '</section>').join('') + '</div>';
    } else {
      const flat = a.pages.flatMap(pg => pg.stickers), first = flat.filter(s => s.on).concat(flat.filter(s => !s.on)).slice(0, 6);
      body = first.length ? '<ul class="hub-grid hub-stks hub-prev" id="' + esc(gid) + '">' + first.map(stickerHTML).join('') + '</ul>' : '<div id="' + esc(gid) + '"></div>';
    }
    const more = a.pages.length && (a.all > 3 || a.pages.some(pg => pg.sealed));
    setHTML(host, '<section class="hub-card hub-aw" aria-labelledby="' + esc(hid) + '"><div class="hub-awh"><h2 id="' + esc(hid) + '">' + ico('notebook', { size: 22 })
      + '<span>' + esc(TXT.album) + '</span></h2>' + aRatio(a.got, a.all, a.all ? a.got / a.all : 0, TXT.albumAria(a.got, a.all)) + '</div>'
      + '<p class="hub-awnote">' + esc(TXT.albumHow) + '</p>' + (a.got ? '' : emptyHTML(TXT.albumEmpty)) + body
      + (more ? moreHTML('album', bidOf(k), open, TXT.albumAll(a.all)) : '') + '</section>');
  }

  // The badge wall as data (for tests): every badge of Rewards.BADGES, the earned ones first, each group in table order.
  function badgeModel(rw, have) {
    const list = rw.BADGES.map(b => {
      const d = own(have, b.id) ? have[b.id] : null;
      return { id: b.id, name: b.name, emo: b.emo, desc: b.desc, secret: !!b.secret, on: !!d, day: d ? String(d) : null };
    });
    const got = list.filter(b => b.on);
    return { got: got.length, all: list.length, list: got.concat(list.filter(b => !b.on)) };
  }
  function badgeHTML(b) {
    if (b.on) {
      return '<li class="hub-bdg on"><span class="hub-disc" aria-hidden="true"><span class="hub-emo">' + esc(b.emo) + '</span></span>'
        + '<b class="hub-bdgn">' + esc(b.name) + '</b><span class="hub-bdgd">' + esc(b.desc) + '</span>'
        + '<span class="hub-bdgw">' + esc(TXT.earnedOn(fmtDay(b.day))) + '</span></li>';
    }
    // locked: what earns it; a secret badge keeps its name and rule hidden until it is earned
    return '<li class="hub-bdg off' + (b.secret ? ' secret' : '') + '"><span class="hub-disc" aria-hidden="true">' + ico('lock', { size: 24 }) + '</span>'
      + '<b class="hub-bdgn">' + esc(b.secret ? TXT.secret : b.name) + '</b><span class="hub-bdgd">' + esc(b.secret ? TXT.secretHow : b.desc) + '</span>'
      + '<span class="hub-sr">' + esc(TXT.notYet) + '</span></li>';
  }
  function badges(sec, k, c) {
    const host = sec.querySelector('[data-rw="badges"]');
    if (!host) return;
    const m = badgeModel(c.rw, c.rw.kidStore(k.key).badges), open = awOpen.has('badges:' + bidOf(k)), hid = 'hubBadgesH_' + bidOf(k);
    const shown = open ? m.list : m.list.slice(0, 6);
    setHTML(host, '<section class="hub-card hub-aw" aria-labelledby="' + esc(hid) + '"><div class="hub-awh"><h2 id="' + esc(hid) + '">' + ico('trophy', { size: 22 })
      + '<span>' + esc(TXT.badges) + '</span></h2>' + aRatio(m.got, m.all, m.all ? m.got / m.all : 0, TXT.badgesAria(m.got, m.all)) + '</div>'
      + (m.got ? '' : emptyHTML(TXT.badgesEmpty))
      + '<ul class="hub-grid hub-bdgs' + (open ? '' : ' hub-prev') + '" id="hubAw_badges_' + esc(bidOf(k)) + '">' + shown.map(badgeHTML).join('') + '</ul>'
      + (m.all > 4 ? moreHTML('badges', bidOf(k), open, TXT.badgesAll(m.all)) : '') + '</section>');
  }

  /* family jar: one for the family, after the kid blocks of «Βραβεία»: the jar drawn with its fill, the ratio, the goal's
     reward; the celebration when it fills (R20) is unchanged */
  function jarView(c) {
    const rw = c.rw, fam = rw.family(), j = rw.jar(rw.totalStars(), fam);
    const box = document.getElementById('rwJar');
    if (!box) return;
    const reward = typeof fam.jarReward === 'string' && fam.jarReward.trim() ? fam.jarReward : TXT.jarReward;
    const frac = Math.min(1, j.goal ? j.fill / j.goal : 0), pct = Math.round(frac * 100);
    box.className = 'hub-card hub-jarc' + (j.full ? ' full' : '');
    box.setAttribute('aria-labelledby', 'hubJarH');
    setHTML(box, '<div class="hub-jar" aria-hidden="true"><span class="hub-jarlid"></span><span class="hub-jarbody"><i style="height:' + pct + '%"></i>'
      + ico('star', { size: 28, cls: 'hub-star' }) + '</span></div>'
      + '<div class="hub-jart"><h2 id="hubJarH">' + esc(TXT.jarTitle) + '</h2><p class="hub-jarsub">' + esc(TXT.jarSub) + '</p>'
      + aRatio(j.fill, j.goal, frac, TXT.jarAria(j.fill, j.goal))
      + '<p class="hub-jarrw">' + ico('gift', { size: 20 }) + '<span>' + esc(TXT.jarPrize(reward)) + '</span></p>'
      + (j.full ? '<p class="hub-jarfull" role="status">' + esc(TXT.jarFull) + '</p>' : '') + '</div>');
    // R20: celebrate once per jar; jarCelebrated holds the jarSpent value of the jar already celebrated.
    if (j.full && fam.jarCelebrated !== fam.jarSpent) {
      // Every child of the family (round 4: not only the one shown), each in its own scope; two children on one track are
      // two helpers. Stars since launch only. Before marking the jar celebrated: a throw here leaves it to the next render.
      let found = [];
      if (famMode()) {
        const S = NSt(), helpers = S.children().filter(ch => S.withChild(ch.id, () => rw.kidStarsSince(ch.track, fam.launch)) > 0);
        for (const ch of helpers) { const got = S.withChild(ch.id, () => rw.onJarFull([ch.track])) || {}; for (const key of Object.keys(got)) found = found.concat(got[key]); }
      } else {
        const got = rw.onJarFull(catKids().map(k => k.key).filter(key => rw.kidStarsSince(key, fam.launch) > 0));
        for (const key of Object.keys(got)) found = found.concat(got[key]);
      }
      fam.jarCelebrated = fam.jarSpent;
      rw.saveFamily(fam);
      const ids = [...new Set(found)];   // one toast per badge, not per kid
      const ui = UI();
      if (ui) {
        ui.toast(TXT.jarFull);
        if (ids.length) ui.celebrate({ starsUp: null, sticker: false, badges: ids, questDone: false });
        else { ui.confetti(); ui.sound('win'); }
      }
    }
  }

  function awardsView(k, c) {
    const sec = document.querySelector('#panelAwards .hub-kid[data-kid="' + bidOf(k) + '"]');
    if (!sec) return;
    step(() => levelView(sec, k, c));
    step(() => album(sec, k, c));
    step(() => badges(sec, k, c));
  }

  /* ---------- «Γονιός»: the sound toggle and the schedule hint (outside the gate), then the parent area ---------- */
  function soundOnce() {
    const host = document.getElementById('hubSound'), ui = UI();
    if (!host || !ui || host.querySelector('.rw-snd')) return;
    const lab = mk('span', 'hub-soundt', TXT.sound);
    host.appendChild(lab);
    const b = ui.soundToggle(host, { icon: true });   // the sound-on and sound-off icons, no emoji (W8)
    if (!b) lab.remove(); else host.hidden = false;
  }
  // The shown kid's subjects without a schedule, named above the gate while the parent area is closed.
  function planHintView(c, k) {
    const p = document.getElementById('hubPlanHint');
    if (!p) return;
    const ks = k ? c.rw.kidStore(k.key) : null, ps = k ? c.rw.kidSubjects(window.CATALOG, window.PLAN, k.key, ks && ks.unlocked) : null;
    const names = k ? subsOf(k).filter(s => { const e = entryOf(ps, s); return !(e && e.active); }).map(s => String(s.name || s.key)) : [];
    const text = names.length && !pState.open ? TXT.planHint(names.join(', ')) : '';
    if (p.textContent !== text) p.textContent = text;
    p.hidden = !text;
  }

  /* ---------- parent area: a 2 s hold gate (light, not security; round 4: the PIN with a family profile), weekly notes,
     jar settings, test dates, backup ---------- */
  const HOLD_MS = 2000, ARM_MS = 5000, GOAL_MIN = 5, GOAL_MAX = 500, REWARD_MAX = 60;
  const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
  const pState = { open: false };
  let holdStop = null;   // the live gate's cancel; one document listener stops a hold when the page is hidden
  let visBound = false;

  function mk(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }
  function msg(node, text, bad) {
    node.textContent = text || '';
    node.className = 'rw-msg' + (bad ? ' err' : '');
  }
  // A state line with its icon (tick, or cross when bad); its textContent stays the text alone.
  function lineMsg(node, text, bad) {
    node.innerHTML = text ? ico(bad ? 'cross' : 'tick', { size: 18 }) + '<span>' + esc(text) + '</span>' : '';
    node.className = 'rw-msg rw-line' + (bad ? ' err' : '');
  }
  function btn(text, cls) { const b = mk('button', 'rw-pbtn' + (cls ? ' ' + cls : ''), text); b.type = 'button'; return b; }
  // A button with an icon before its text (textContent stays the text).
  function tbtn(icon, text, cls) { const b = btn('', cls); b.innerHTML = ico(icon, { size: 20 }) + '<span>' + esc(text) + '</span>'; return b; }
  // An icon-only button; its name is the label.
  function ibtn(icon, label) { const b = btn('', 'rw-ibtn'); b.innerHTML = ico(icon, { size: 22 }); b.setAttribute('aria-label', label); return b; }

  // Press and hold: pointer (mouse, touch, pen) or Enter/Space. Release before HOLD_MS cancels; a click alone does nothing.
  function gate(host) {
    const b = mk('button', 'rw-gate');
    b.type = 'button';
    b.setAttribute('aria-describedby', 'rwGateHint');
    b.innerHTML = '<svg class="rw-ring" viewBox="0 0 36 36" aria-hidden="true"><circle class="bg" cx="18" cy="18" r="15.9"/>'
      + '<circle class="fg" cx="18" cy="18" r="15.9" pathLength="100"/></svg>' + ico('lock', { size: 20, cls: 'rw-gate-i' }) + '<span></span>';
    b.querySelector('span').textContent = TXT.pGate;
    const hint = mk('small', 'rw-gate-hint', TXT.pHint);
    hint.id = 'rwGateHint';
    let timer = null;
    const stop = () => { clearTimeout(timer); timer = null; b.classList.remove('holding'); };
    const start = () => {
      if (timer) return;
      b.classList.add('holding');
      timer = setTimeout(() => { stop(); pState.open = true; render(); const t = document.getElementById('rwPTitle'); if (t) t.focus(); }, HOLD_MS);
    };
    b.addEventListener('pointerdown', e => { if (e.button === 0) { try { b.setPointerCapture(e.pointerId); } catch (err) { /* capture is optional */ } start(); } });
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(ev => b.addEventListener(ev, stop));
    b.addEventListener('pointerleave', e => { if (!b.hasPointerCapture || !b.hasPointerCapture(e.pointerId)) stop(); });   // capture refused
    holdStop = stop;
    if (!visBound) { visBound = true; document.addEventListener('visibilitychange', () => { if (document.hidden && holdStop) holdStop(); }); }
    b.addEventListener('contextmenu', e => e.preventDefault());   // a long touch must not open the context menu
    b.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (!e.repeat) start(); } });
    b.addEventListener('keyup', e => { if (e.key === 'Enter' || e.key === ' ') stop(); });
    b.addEventListener('blur', stop);
    host.append(b, hint);
  }

  /* ---------- round 4 (W8): the parent PIN, the dialogs, the child the parent area edits ----------
     With a family profile the parent area opens with the 4-digit PIN (record 3.11 to 3.13, AD33; mockup 06), checked on
     the device by engine/pin.js (window.NoosPin, check mode: failures and the 60 s pause in noos_pin_fail). «Ξέχασα το PIN»
     asks for the account password (NoosAuth.checkPassword: a second client, the device's session untouched), then a new
     PIN entered twice, hashed by NoosPin.hash and saved by NoosAuth.setPin, which refreshes the profile (the PIN reaches
     the family's other devices with their next my_family). A family without a PIN (the existing family after the
     conversion) sets one first, behind the account password. Without a family profile: the 2 s hold, as round 3. The PIN
     is a gate for children, not a security boundary (brief 11.7): every server action is the account's. The digits and
     the password live only in the closures of engine/pin.js and the form handlers below: never stored, logged or put in
     an attribute or a URL. */
  const Pin = () => window.NoosPin || null;
  const Auth = () => window.NoosAuth || null;
  const hasPin = () => { const p = famMode() ? NSt().profile() : null, P = Pin(); return !!(p && P && typeof p.pin === 'string' && P.PIN_RE.test(p.pin)); };
  const MIN_PW = 8, NAME_MAX = 20;
  const charsOf = s => Array.from(String(s)).length;

  // The family mode gate: one tap opens the PIN (no hold).
  function pinEntry(host) {
    const b = mk('button', 'rw-gate rw-gatepin');
    b.type = 'button';
    b.setAttribute('aria-describedby', 'rwGateHint');
    b.innerHTML = ico('lock', { size: 20, cls: 'rw-gate-i' }) + '<span>' + esc(TXT.pGate) + '</span>';
    const hint = mk('small', 'rw-gate-hint', TXT.pPinHint);
    hint.id = 'rwGateHint';
    b.onclick = () => pinGate(null);
    holdStop = null;
    host.append(b, hint);
  }
  // Opens the parent area after the PIN (before: `before()`, e.g. «Γονιός» chosen from «Ποιος παίζει;»), focus on its title.
  function pinGate(before) {
    const d = dialog(TXT.pGate);
    const opened = () => {
      d.close(true);
      pState.open = true; pChild = null;
      if (typeof before === 'function') before();
      render();
      const t = document.getElementById('rwPTitle');
      if (t) t.focus();
    };
    if (!Pin()) { d.title(TXT.pinTitle); const e = mk('p', 'hub-dlgerr', TXT.other); e.setAttribute('role', 'alert'); d.step(e); d.focusTitle(); return; }
    if (hasPin()) checkStep(d, TXT.pinTitle, TXT.pinPrompt, opened, () => pwStep(d, TXT.forgotTitle, TXT.forgotIntro, () => setStep(d, opened)));
    else pwStep(d, TXT.pinSetTitle, TXT.pinSetIntro, () => setStep(d, opened));
  }
  // «Άλλαξε PIN» of the account card: the PIN now (or «Ξέχασα το PIN»), then the new one twice.
  function changePin(out) {
    if (!Pin()) return;
    const d = dialog(TXT.acTitle);
    const done = () => { d.close(false); lineMsg(out, TXT.pinDone); };
    const fresh = () => setStep(d, done);
    if (hasPin()) checkStep(d, TXT.chPinTitle, TXT.chPinPrompt, fresh, () => pwStep(d, TXT.forgotTitle, TXT.forgotIntro, fresh));
    else pwStep(d, TXT.pinSetTitle, TXT.pinSetIntro, fresh);
  }
  // check: the keypad against the family's hash
  function checkStep(d, title, prompt, ok, forgot) {
    d.title(title);
    const host = mk('div', 'hub-dlgpad');
    d.step(host);
    const pad = Pin().pad(host, { mode: 'check', stored: NSt().profile().pin, title: prompt, onDone: ok, onForgot: forgot });
    if (pad) d.own(() => pad.destroy());
    d.focusTitle();
  }
  // set: a new PIN twice, hashed and saved to the family (offline: refused with the line, record 3.11); `err` a line from
  // the previous try
  function setStep(d, done, err) {
    d.title(TXT.pinNewTitle);
    const e = mk('p', 'hub-dlgerr', err || ''), host = mk('div', 'hub-dlgpad');
    e.setAttribute('role', 'alert');
    d.step(e, host);
    let busy = false;
    const pad = Pin().pad(host, { mode: 'set', title: TXT.pinNewPrompt, onDone: async pin => {
      if (busy) return;
      busy = true;
      const h = await Pin().hash(pin), A = Auth();
      let r = { ok: false, error: 'other' };
      if (h && !A) r.error = 'network';
      else if (h) { try { r = await A.setPin(h); } catch (x) { r = { ok: false, error: 'other' }; } }
      if (dlg !== d) return;
      if (r && r.ok) { Pin().clearFails(); done(); return; }
      setStep(d, done, r && r.error === 'network' ? TXT.offline : TXT.other);
    } });
    if (pad) d.own(() => pad.destroy());
    d.focusTitle();
  }
  // A password field with the show-password control (the eye of accept.html); the value is read once by the caller.
  function pwField(id, label, ac, hintText) {
    const wrap = mk('div', 'hub-dlgfield'), l = mk('label', '', label), row = mk('div', 'hub-pw'), input = mk('input'), eye = mk('button', 'hub-eye');
    l.htmlFor = id;
    Object.assign(input, { type: 'password', id, autocomplete: ac, spellcheck: false });
    input.setAttribute('autocapitalize', 'none');
    eye.type = 'button'; eye.id = id + 'Eye';
    eye.setAttribute('aria-controls', id);
    const paint = on => { eye.setAttribute('aria-pressed', String(on)); eye.setAttribute('aria-label', on ? TXT.pwHide : TXT.pwShow); eye.innerHTML = ico(on ? 'eye-off' : 'eye', { size: 22 }); };
    const hide = () => { input.type = 'password'; paint(false); };
    eye.onclick = () => { if (input.type === 'password') { input.type = 'text'; paint(true); } else hide(); };
    paint(false);
    row.append(input, eye);
    wrap.append(l, row);
    if (hintText) { const h = mk('p', 'hub-dlghint', hintText); h.id = id + 'Hint'; input.setAttribute('aria-describedby', h.id); wrap.appendChild(h); }
    return { wrap, input, hide };
  }
  function textField(id, label, type, ac) {
    const wrap = mk('div', 'hub-dlgfield'), l = mk('label', '', label), input = mk('input');
    l.htmlFor = id;
    Object.assign(input, { type, id, autocomplete: ac, spellcheck: false });
    wrap.append(l, input);
    return { wrap, input };
  }
  // A form of the dialog: its fields, the error line (role="alert") and the one primary button; `submit(busy)` runs on the
  // button or Enter, never twice at once.
  function dlgForm(d, intro, fields, label, submit) {
    const form = mk('form', 'hub-dlgform'), err = mk('p', 'hub-dlgerr'), go = mk('button', 'hub-dlgprimary', label);
    form.method = 'post'; form.noValidate = true;
    err.setAttribute('role', 'alert'); err.id = 'hubDlgErr';
    go.type = 'submit'; go.id = 'hubDlgGo';
    if (intro) form.appendChild(mk('p', 'hub-dlgtext', intro));
    form.append(...fields, err, go);
    // W11: the error line describes every field, after its own hint (CLAUDE.md, Accessibility: errors tied to their input)
    for (const i of form.querySelectorAll('input')) i.setAttribute('aria-describedby', ((i.getAttribute('aria-describedby') || '') + ' ' + err.id).trim());
    let busy = false;
    form.addEventListener('submit', async ev => {
      ev.preventDefault();
      if (busy) return;
      busy = true; go.setAttribute('aria-disabled', 'true');
      try { await submit(t => { err.textContent = t || ''; }); } catch (x) { err.textContent = TXT.other; }
      busy = false; go.removeAttribute('aria-disabled');
    });
    d.step(form);
    return { form, err };
  }
  // The account password (record 3.13): checked on a second client, then `next()`. Without a session on this device (it
  // expired) the same form signs in with email and password, and the hub reloads, as after the account card's sign-in.
  function pwStep(d, title, intro, next) {
    d.title(title);
    const A = Auth(), signedIn = !!(A && A.hasSession());
    const mail = signedIn ? null : textField('hubDlgMail', TXT.syEmail, 'email', 'username');
    const pw = pwField('hubDlgPw', signedIn ? TXT.pwLabel : TXT.syPass, 'current-password');
    const f = dlgForm(d, signedIn ? intro : TXT.pwSignIn, mail ? [mail.wrap, pw.wrap] : [pw.wrap], signedIn ? TXT.pwNext : TXT.sySignIn, async say => {
      let v = pw.input.value;
      pw.input.value = ''; pw.hide();
      if (!v) { say(TXT.pwEmpty); pw.input.focus(); return; }
      if (!A) { v = ''; say(TXT.offline); return; }
      say('');
      let r = null;
      try { r = signedIn ? await A.checkPassword(v) : await A.signIn(mail.input.value, v, { remember: true }); } catch (x) { r = null; }
      v = '';
      if (dlg !== d) return;
      if (r && r.ok) { if (!signedIn) { reload(); return; } Pin().clearFails(); next(); return; }
      const e = r && r.error;
      say(e === 'credentials' ? (signedIn ? TXT.pwWrong : TXT.syBad) : e === 'network' ? TXT.offline : e === 'removed' ? TXT.syRemoved : e === 'empty' ? TXT.syEmpty : TXT.other);
      pw.input.focus();
    });
    f.form.querySelector('input').focus();
  }

  /* One full-screen dialog at a time (mockup 06's frame: the cover top bar with «Πίσω» and the label, then one column) for
     the PIN steps, the child sheets and «Άλλαξε κωδικό». role="dialog" and aria-modal; the rest of the page is inert while
     it is open; Tab stays inside; Escape or «Πίσω» closes it and the focus goes back to the control that opened it. A step
     replaces the column (destroying the keypad it drew). */
  let dlg = null;
  const FOCUSABLE = 'button, input, select, textarea, a[href], [tabindex]';
  function dialog(ctx) {
    if (dlg) dlg.close(false);
    const opener = document.activeElement, root = mk('div', 'hub-dlg'), top = mk('div', 'hub-dlgtop'), topin = mk('div', 'hub-dlgtopin');
    root.id = 'hubDlg';
    root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-labelledby', 'hubDlgT');
    const back = mk('button', 'hub-dlgback'), lab = mk('div', 'hub-dlglab'), t = mk('h2', 'hub-dlgt');
    back.type = 'button'; back.id = 'hubDlgBack';
    back.setAttribute('aria-label', TXT.dBack);
    back.innerHTML = ico('back', { size: 24 });
    t.id = 'hubDlgT'; t.tabIndex = -1;
    lab.append(mk('p', 'hub-dlgctx', ctx), t);
    topin.append(back, lab);
    top.appendChild(topin);
    const main = mk('div', 'hub-dlgmain'), col = mk('div', 'hub-dlgcol');
    main.appendChild(col);
    root.append(top, main);
    const inerted = [];
    for (const e of [...document.body.children]) if (!e.inert) { e.inert = true; inerted.push(e); }
    document.body.appendChild(root);
    document.body.classList.add('hub-dlgon');
    const title = document.title;
    let parts = [];
    const d = {
      root, col,
      title(text) { t.textContent = text; document.title = text; },
      step(...nodes) { parts.forEach(f => f()); parts = []; col.replaceChildren(...nodes); main.scrollTop = 0; },
      own(f) { parts.push(f); },
      focusTitle() { t.focus(); },
      // done: the dialog did its work and the caller moves the focus; else the focus goes back to the opener
      close(done) {
        if (dlg !== d) return;
        dlg = null;
        parts.forEach(f => f()); parts = [];
        root.remove();
        inerted.forEach(e => { e.inert = false; });
        document.body.classList.remove('hub-dlgon');
        document.title = title;
        if (!done && opener && opener.isConnected && typeof opener.focus === 'function') opener.focus();
      },
    };
    back.onclick = () => d.close(false);
    root.addEventListener('keydown', e => {
      if (e.key === 'Escape') { e.preventDefault(); d.close(false); return; }
      if (e.key !== 'Tab') return;
      const fs = [...root.querySelectorAll(FOCUSABLE)].filter(x => !x.disabled && x.tabIndex >= 0 && x.getClientRects().length);
      if (!fs.length) { e.preventDefault(); return; }
      const at = document.activeElement, first = fs[0], last = fs[fs.length - 1];
      if (e.shiftKey && (at === first || !root.contains(at))) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && (at === last || !root.contains(at))) { e.preventDefault(); first.focus(); }
    });
    dlg = d;
    return d;
  }

  // The child whose cards the parent area shows (family mode; record 10.3 `pKid`, here pChild): the hub's active child
  // when the area opens, and again whenever the top bar's switch changes it; a chip changes it without touching the
  // device's active child. Its view (viewOf) carries the child, so every card reads and writes in its scope (inKid).
  let pChild = null, pSeen;
  function parentChild() {
    const S = NSt(), kids = S.children(), act = S.active(), a = act ? act.id : null;
    if (a !== pSeen) { pSeen = a; if (a) pChild = a; }
    if (!kids.some(k => k.id === pChild)) pChild = a || (kids[0] ? kids[0].id : null);
    return kids.find(k => k.id === pChild) || null;
  }
  // The views the parent cards draw: the chosen child's (family), every catalog track (anonymous, round 3).
  function parentKids() {
    if (!famMode()) return catKids();
    const v = viewOf(parentChild());
    return v ? [v] : [];
  }
  // Child chips (mockup 07), two children only: whose cards are edited.
  function kidChips(box) {
    const kids = NSt().children(), sig = JSON.stringify([kids, pChild]);
    if (box.dataset.sig === sig) return;
    box.dataset.sig = sig;
    box.textContent = '';
    box.hidden = kids.length < 2;
    if (box.hidden) return;
    for (const ch of kids) {
      const b = mk('button', 'rw-chip');
      b.type = 'button'; b.id = 'rwChip_' + ch.id; b.dataset.child = ch.id;
      b.setAttribute('aria-pressed', String(ch.id === pChild));
      b.innerHTML = avatar(ch, 'sm') + '<span>' + esc(ch.name) + '</span>';
      b.onclick = () => {
        if (pChild === ch.id) return;
        pChild = ch.id;
        render();
        const n = document.getElementById(b.id);
        if (n) n.focus();
      };
      box.appendChild(b);
    }
  }

  /* «Τα παιδιά μου» (mockup 07, brief 10.7, D4, D5): per child the avatar, the name, the class locked, and the edit button
     (the sheet: name and hero; the class shown, locked). With one child, the dashed «Πρόσθεσε δεύτερο παιδί» (the sheet:
     name, hero, class from the catalog's tracks; the class locks once saved; the database refuses a third child). Writes
     go through the account's client (record 2.3: `kids` insert, `name` and `avatar` update), then NoosAuth.family()
     refreshes noos_profile and the hub renders again; the family's other devices see the change at their next sync. */
  let kidsMsg = null;   // the card's status line, kept across rebuilds so it is announced
  function kidsCard(sec) {
    const kids = NSt().children();
    let card = document.getElementById('rwKids');
    if (!card) { card = mk('div', 'rw-pcard rw-kids'); card.id = 'rwKids'; sec.appendChild(card); }
    if (!kidsMsg) { kidsMsg = mk('p', 'rw-msg'); kidsMsg.setAttribute('role', 'status'); kidsMsg.id = 'rwKidsMsg'; }
    const sig = JSON.stringify(kids);
    if (card.dataset.sig === sig) return;
    card.dataset.sig = sig;
    const rows = kids.map(ch => {
      const row = mk('div', 'rw-kid'), face = mk('span', 'rw-kidav'), t = mk('div', 'rw-kidt'), cls = mk('span', 'rw-kidc'), edit = ibtn('edit', TXT.kEdit(ch.name));
      row.dataset.child = ch.id;
      face.innerHTML = avatar(ch, 'md');
      cls.innerHTML = ico('lock', { size: 16 }) + '<span aria-hidden="true">' + esc(trackName(ch.track)) + '</span><span class="hub-sr">'
        + esc(TXT.kClassOf(trackName(ch.track))) + '</span>';
      t.append(mk('b', 'rw-kidn', ch.name), cls);
      edit.id = 'rwKidEdit_' + ch.id;
      edit.onclick = () => kidSheet(ch);
      row.append(face, t, edit);
      return row;
    });
    const parts = [...rows, mk('p', 'rw-psub', TXT.kLock)];
    if (kids.length < 2) {
      const add = mk('button', 'rw-kidadd');
      add.type = 'button'; add.id = 'rwKidAdd';
      add.innerHTML = ico('add', { size: 22 }) + '<span>' + esc(TXT.kAdd) + '</span>';
      add.onclick = () => kidSheet(null);
      parts.push(add);
    }
    parts.push(kidsMsg);
    card.replaceChildren(...parts);
  }
  // Writes a child through the account's client: 'ok', 'offline', 'max' (the third child) or 'other'.
  async function kidWrite(vals, id) {
    const A = Auth(), c = A ? await A.client() : null;
    if (!c) return 'offline';
    let r;
    try {
      r = id ? await c.from('kids').update(vals).eq('id', id).select('id') : await c.from('kids').insert(vals).select('id');
    } catch (e) { return 'offline'; }
    if (!r) return 'offline';
    if (r.error) return r.error.code === '23514' ? 'max' : r.status === 0 || !r.error.code ? 'offline' : 'other';
    if (!Array.isArray(r.data) || !r.data.length) return 'other';
    await A.family();   // the profile follows (a failed read leaves it to the next sync cycle's my_family)
    return 'ok';
  }
  // The edit sheet (`ch` a child) or the add sheet (`ch` null).
  function kidSheet(ch) {
    const add = !ch, d = dialog(TXT.kTitle), prof = NSt().profile();
    d.title(add ? TXT.aTitle : TXT.eTitle);
    const name = textField('hubKidName', TXT.eName, 'text', 'off');
    name.input.maxLength = NAME_MAX * 2;   // astral characters count twice in maxlength; the check below counts characters
    name.input.value = add ? '' : ch.name;
    const heroLab = mk('p', 'hub-dlglbl', TXT.eHero), heroBox = mk('div', 'hub-dlghero');
    heroLab.id = 'hubKidHeroL';
    const used = NSt().children().map(k => k.avatar);
    const firstFree = () => { const l = window.Avatar && typeof window.Avatar.pickable === 'function' ? window.Avatar.pickable() : []; const e = l.find(x => !used.includes(x.key)) || l[0]; return e ? e.key : 'ninja'; };
    let hero = add ? firstFree() : ch.avatar;
    const pk = window.Avatar && typeof window.Avatar.picker === 'function' ? window.Avatar.picker(heroBox, { value: hero, name: name.input.value, label: TXT.eHero, onChange: k => { hero = k; } }) : null;
    if (pk) hero = pk.value();
    const cls = mk('div', 'hub-dlgfield');
    let track = add ? null : ch.track;
    if (add) {
      const l = mk('p', 'hub-dlglbl', TXT.eClass), seg = mk('div', 'hub-seg'), hint = mk('p', 'hub-dlghint', TXT.aClassHint);
      l.id = 'hubKidClassL'; hint.id = 'hubKidClassH';
      seg.setAttribute('role', 'group'); seg.setAttribute('aria-labelledby', l.id); seg.setAttribute('aria-describedby', hint.id);
      for (const k of catKids()) {
        const b = mk('button', '', trackName(k.key));
        b.type = 'button'; b.dataset.track = k.key; b.setAttribute('aria-pressed', 'false');
        b.onclick = () => { track = k.key; seg.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === b))); };
        seg.appendChild(b);
      }
      cls.append(l, seg, hint);
    } else {
      const l = mk('p', 'hub-dlglbl', TXT.eClass), v = mk('p', 'hub-dlglock');
      v.innerHTML = ico('lock', { size: 18 }) + '<span>' + esc(trackName(ch.track)) + '</span>';
      cls.append(l, v, mk('p', 'hub-dlghint', TXT.eClassLocked));
    }
    const heroWrap = mk('div', 'hub-dlgfield');
    heroWrap.append(heroLab, heroBox);
    const f = dlgForm(d, '', [name.wrap, heroWrap, cls], add ? TXT.aSave : TXT.eSave, async say => {
      const n = String(name.input.value).replace(/[\u0000-\u001F\u007F-\u009F]/g, '').trim(), len = charsOf(n);
      if (!len) { say(TXT.nameEmpty); name.input.setAttribute('aria-invalid', 'true'); name.input.focus(); return; }
      // the length in characters, as the database's char_length counts them (an emoji is one)
      if (len > NAME_MAX) { say(TXT.nameLong(len)); name.input.setAttribute('aria-invalid', 'true'); name.input.focus(); return; }
      name.input.removeAttribute('aria-invalid');
      if (add && !catKids().some(k => k.key === track)) { const ks = catKids(); say(TXT.trackPick(ks.length ? trackName(ks[ks.length - 1].key) : '')); const b = d.root.querySelector('.hub-seg button'); if (b) b.focus(); return; }
      say('');
      const res = add ? await kidWrite({ family_id: prof.family, name: n, avatar: hero, track })
        : await kidWrite({ name: n, avatar: hero }, ch.id);
      if (dlg !== d) return;
      if (res !== 'ok') { say(res === 'offline' ? TXT.offline : res === 'max' ? TXT.aMax : TXT.other); return; }
      d.close(false);
      render();
      lineMsg(kidsMsg, add ? TXT.kAdded(n) : TXT.kSaved);
      const back = document.getElementById(add ? 'rwKidEdit_' + ((NSt().children()[1] || {}).id || '') : 'rwKidEdit_' + ch.id);
      if (back) back.focus();
    });
    d.own(() => { if (pk) pk.destroy(); });   // after the form is the step (a step destroys what the previous one owned)
    name.input.focus();
  }

  /* The account card (mockup 07; replaces the round 3 sync card in family mode): the email, the sync state, «Άλλαξε
     κωδικό», «Άλλαξε PIN», «Αποσύνδεση», and the link to admin.html when noos_profile.admin is true. Signed out (an
     expired session), the round 3 sign-in form. «Άλλαξε κωδικό» checks the current password first (NoosAuth.checkPassword),
     then changes it (NoosAuth.changePassword), so a wrong current password is refused whether or not the server checks it
     (W5's note). «Αποσύνδεση»: NoosAuth.signOut, then the hub reloads itself (record 3.14, 5.6: the children's data stays). */
  let acctMsg = null;
  function acctIn(card) {
    const h = mk('h4', 'hub-sr', TXT.acTitle), as = mk('p', 'rw-acmail'), line = mk('p', 'rw-msg'), retry = btn(TXT.syRetry);
    h.id = 'rwSyncH'; h.tabIndex = -1; as.id = 'rwSyncAs'; line.id = 'rwSyncState'; line.setAttribute('role', 'status');
    retry.id = 'rwSyncRetry';
    retry.onclick = () => { if (window.Sync) window.Sync.sync(); };
    if (!acctMsg) { acctMsg = mk('p', 'rw-msg'); acctMsg.setAttribute('role', 'status'); acctMsg.id = 'rwAcctMsg'; }
    const grid = mk('div', 'rw-acbtns'), pw = btn(TXT.acPw), pin = btn(TXT.acPin), out = btn(TXT.acOut, 'rw-acout');
    pw.id = 'rwAcctPw'; pin.id = 'rwAcctPin'; out.id = 'rwSyncSignOut';
    pw.onclick = () => changePassword();
    pin.onclick = () => changePin(acctMsg);
    out.onclick = async () => {
      out.disabled = true;
      try { if (Auth()) await Auth().signOut(); } catch (e) { console.error(e); }
      reload();
    };
    grid.append(pw, pin);
    card.append(h, as, line, retry, grid, out, acctMsg);
  }
  // «Άλλαξε κωδικό»: the current password and the new one (8 characters at least, as accept.html).
  function changePassword() {
    const d = dialog(TXT.acTitle);
    d.title(TXT.acPw);
    const cur = pwField('hubPwCur', TXT.cpwCur, 'current-password'), nxt = pwField('hubPwNew', TXT.cpwNew, 'new-password', TXT.cpwHint);
    dlgForm(d, '', [cur.wrap, nxt.wrap], TXT.eSave, async say => {
      let a = cur.input.value, b = nxt.input.value;
      const clear = () => { a = ''; b = ''; cur.input.value = ''; nxt.input.value = ''; cur.hide(); nxt.hide(); };
      if (!a) { clear(); say(TXT.pwEmpty); cur.input.focus(); return; }
      if (charsOf(b) < MIN_PW) { const n = charsOf(b); nxt.input.value = ''; b = ''; nxt.hide(); say(TXT.cpwShort(n)); nxt.input.focus(); return; }
      const A = Auth();
      if (!A) { clear(); say(TXT.offline); return; }
      say('');
      let r = null;
      try { r = await A.checkPassword(a); if (r && r.ok) r = await A.changePassword(a, b); } catch (e) { r = null; }
      clear();
      if (dlg !== d) return;
      if (r && r.ok) { d.close(false); lineMsg(acctMsg, TXT.cpwDone); return; }
      const e = r && r.error;
      say(e === 'credentials' ? TXT.cpwCurWrong : e === 'weak' ? TXT.cpwWeak : e === 'network' ? TXT.offline : TXT.other);
      (e === 'weak' ? nxt.input : cur.input).focus();
    });
    cur.input.focus();
  }
  // The admin link (AD35): only for an admin profile; the server is the gate.
  function adminLink(sec) {
    const p = famMode() ? NSt().profile() : null, on = !!(p && p.admin === true);
    let a = document.getElementById('rwAdmin');
    if (!on) { if (a) a.remove(); return; }
    if (a) return;
    a = mk('a', 'rw-admin');
    a.id = 'rwAdmin'; a.href = 'admin.html';
    a.innerHTML = ico('shield', { size: 20 }) + '<span>' + esc(TXT.acAdmin) + '</span>' + ico('chevron-right', { size: 20 });
    sec.appendChild(a);
  }

  function weeklyNotes(box, c) {
    box.textContent = '';
    for (const k of parentKids()) {
      const w = inKid(k, () => c.rw.weekly(k.key, c.day)), card = mk('div', 'rw-week');
      card.appendChild(mk('h4', '', TXT.wTitle(nameOf(k))));
      const ul = mk('ul', 'rw-week-l');
      const names = w.badges.map(id => c.rw.BADGES.find(b => b.id === id)).filter(Boolean).map(b => b.emo + ' ' + b.name);
      [TXT.wDays(w.daysActive), TXT.wAns(w.n, w.n ? Math.round(w.ok / w.n * 100) : 0), TXT.wStars(w.stars),
        names.length ? TXT.wBadges + names.join(', ') : TXT.wNoBadges].forEach(t => ul.appendChild(mk('li', '', t)));
      const days = mk('span', 'hub-bar rw-week-bar');   // the days drawn too (D6)
      days.setAttribute('aria-hidden', 'true');
      days.innerHTML = '<i style="width:' + Math.round(Math.max(0, Math.min(7, Number(w.daysActive) || 0)) / 7 * 100) + '%"></i>';
      ul.firstChild.appendChild(days);
      card.appendChild(ul);
      if (w.weakest.length) {
        card.appendChild(mk('p', 'rw-week-wh', TXT.wWeak));
        const wl = mk('ul', 'rw-week-weak');
        for (const r of w.weakest) {
          const m = c.man(String(r.pageId)), li = mk('li'), link = href(r.file);
          const a = mk(link ? 'a' : 'span', 'rw-week-a');
          if (link) a.href = link;
          a.appendChild(mk('b', '', String(r.label)));
          a.appendChild(mk('small', '', (m && typeof m.title === 'string' ? m.title + ', ' : '') + Math.round(r.value * 100) + '%'));
          li.appendChild(a); wl.appendChild(li);
        }
        card.appendChild(wl);
      } else card.appendChild(mk('p', 'rw-week-none', TXT.wNoWeak));
      box.appendChild(card);
    }
  }

  function jarSettings(box) {
    const rw = R(), fam = rw.family();
    box.appendChild(mk('h4', '', TXT.jSet));
    const goal = mk('input'), reward = mk('input');
    Object.assign(goal, { type: 'number', min: GOAL_MIN, max: GOAL_MAX, step: 1, id: 'rwJGoal', value: String(rw.jar(0, fam).goal) });
    goal.inputMode = 'numeric';
    Object.assign(reward, { type: 'text', maxLength: REWARD_MAX, id: 'rwJReward', value: typeof fam.jarReward === 'string' ? fam.jarReward : '' });
    const lg = mk('label', 'rw-field', TXT.jGoal), lr = mk('label', 'rw-field', TXT.jReward);
    lg.htmlFor = 'rwJGoal'; lr.htmlFor = 'rwJReward';
    const save = btn(TXT.jSave), out = mk('p', 'rw-msg');
    out.setAttribute('role', 'status');
    save.onclick = () => {
      const g = Number(goal.value), text = reward.value.trim();
      if (!goal.value.trim() || !Number.isInteger(g) || g < GOAL_MIN || g > GOAL_MAX) return msg(out, TXT.jBadGoal, true);
      if (text.length > REWARD_MAX) return msg(out, TXT.jBadReward, true);
      const f = R().family();
      f.jarGoal = g; f.jarReward = text;
      if (!R().jar(R().totalStars(), f).full) delete f.jarCelebrated;   // a jar refilled under a new goal is celebrated again
      R().saveFamily(f);
      msg(out, TXT.jSaved);
      render();
      syncForms();
    };
    const give = btn(TXT.jGiven, 'rw-give'), gout = mk('p', 'rw-msg'), ghint = mk('p', 'rw-psub', TXT.jNotFull);
    give.id = 'rwGive'; ghint.id = 'rwGiveHint'; give.setAttribute('aria-describedby', 'rwGiveHint');
    gout.setAttribute('role', 'status');
    let armed = null;
    const disarm = () => { clearTimeout(armed); armed = null; give.textContent = TXT.jGiven; give.classList.remove('armed'); };
    give.onclick = () => {
      if (!armed) { give.textContent = TXT.jGivenSure; give.classList.add('armed'); armed = setTimeout(disarm, ARM_MS); return; }
      disarm();
      const f = R().family(), j = R().jar(R().totalStars(), f);
      if (!j.full) return msg(gout, TXT.jNotFull, true);
      f.jarSpent = (Number(f.jarSpent) || 0) + j.goal;
      R().saveFamily(f);
      msg(gout, TXT.jGivenDone);
      render();
      syncForms();
    };
    box.append(lg, goal, lr, reward, save, out, give, ghint, gout);
  }

  // Puts stored values back into the open panel's inputs (after a restore or any save in the panel).
  function syncForms() {
    const rw = R(), host = document.getElementById('rwParent');
    if (!rw || !host) return;
    const fam = rw.family(), g = document.getElementById('rwJGoal'), r = document.getElementById('rwJReward'), cache = {};
    if (g) g.value = String(rw.jar(0, fam).goal);
    if (r) r.value = typeof fam.jarReward === 'string' ? fam.jarReward : '';
    host.querySelectorAll('input[type=date][data-kid]').forEach(i => {
      const k = i.dataset.kid, d = cache[k] || (cache[k] = inKid(parentKids().find(x => x.key === k), () => rw.kidStore(k).testDates) || {});
      i.value = own(d, i.dataset.page) ? d[i.dataset.page] : '';
      step(() => planHint(i));
    });
  }

  // Next to a test-date field: the plan's `test` date as a hint while the device has no date of its own (the field keeps
  // only the device value; Rewards.testDateFor falls back to the plan). No hint element at all otherwise.
  function planHint(inp) {
    const rw = R(), row = inp.parentElement, id = inp.id + '_plan';
    let hint = row.querySelector('.rw-thint');
    const d = !inp.value && rw ? rw.planTest(window.PLAN, inp.dataset.kid, inp.dataset.page) : null;
    if (!d) { if (hint) { hint.remove(); inp.removeAttribute('aria-describedby'); } return; }
    if (!hint) {
      hint = mk('small', 'rw-thint');
      hint.id = id;
      const out = row.querySelector('.rw-msg');
      if (out) out.insertAdjacentElement('beforebegin', hint); else row.appendChild(hint);
      inp.setAttribute('aria-describedby', id);
    }
    hint.textContent = TXT.tPlan(d);
  }

  // The «Δόθηκε η ανταμοιβή» button is live only while the jar is full; refreshed on every render.
  function giveState() {
    const g = document.getElementById('rwGive'), hint = document.getElementById('rwGiveHint');
    if (!g) return;
    const rw = R(), full = rw.jar(rw.totalStars(), rw.family()).full;
    g.disabled = !full;
    if (hint) hint.hidden = full;
  }

  function testDates(box, c) {
    box.appendChild(mk('h4', '', TXT.tTitle));
    box.appendChild(mk('p', 'rw-psub', TXT.tSub));
    for (const k of parentKids()) {
      const pages = pagesOf(k);
      if (!pages.length) continue;
      box.appendChild(mk('h5', '', nameOf(k)));
      for (const { p } of pages) {
        const row = dateRow(k, p, c, 'rwT_', String(p.title || p.id || ''));
        if (row) box.appendChild(row);
      }
    }
  }
  // One test-date row (label, date field, «Καθαρισμός», status) for page `p` of kid `k`, field id pre + kid + '_' + page id.
  // Used by the test dates card (rwT_) and by the schedule editor for the current unit's pages (rwTS_); both write the kid
  // store's testDates, and syncForms keeps every field of a page equal. Null for a page without an id.
  function dateRow(k, p, c, pre, label) {
    const id = String(p.id || '');
    if (!id) return null;
    const row = mk('div', 'rw-trow'), inp = mk('input'), lab = mk('label', 'rw-tlab', label);
    const dates = inKid(k, () => c.rw.kidStore(k.key).testDates) || {};
    Object.assign(inp, { type: 'date', id: pre + k.key + '_' + id, min: c.day, value: own(dates, id) ? dates[id] : '' });
    inp.dataset.kid = k.key; inp.dataset.page = id;
    lab.htmlFor = inp.id;
    const clr = btn(TXT.tClear, 'rw-tclr'), out = mk('span', 'rw-msg');
    out.setAttribute('role', 'status'); out.id = inp.id + '_msg';
    const now = () => document.getElementById(out.id) || out;   // the editor's rows are rebuilt by the render a save runs
    const put = v => {
      inKid(k, () => {
        const kid = R().kidStore(k.key);
        if (v) kid.testDates[id] = v; else delete kid.testDates[id];
        R().saveKid(k.key, kid);
      });
      render();   // the countdowns follow at once
      syncForms();
    };
    inp.onchange = () => {
      const v = inp.value;
      if (!v) { put(''); return msg(now(), TXT.tCleared); }
      if (!DATE_RE.test(v) || R().addDays(v, 0) !== v) return msg(out, TXT.tBad, true);
      put(v); msg(now(), TXT.tSaved);
    };
    clr.onclick = () => { inp.value = ''; put(''); msg(now(), TXT.tCleared); };
    clr.setAttribute('aria-label', TXT.tClear + ': ' + lab.textContent);
    clr.id = inp.id + '_clr';
    row.append(lab, inp, clr, out);
    step(() => planHint(inp));
    return row;
  }

  // «Άνοιξε όλο το κεφάλαιο» (round 3, W3): one row per chapter page of each kid, a button (armed: a second tap confirms,
  // since it cannot be undone) or, once done, «Ανοιχτό από τον γονιό». Writes progress_<id>._path.all (Rewards.openChapter);
  // an open chapter page follows through its storage listener.
  function openCard(box) {
    box.appendChild(mk('h4', '', TXT.oTitle));
    box.appendChild(mk('p', 'rw-psub', TXT.oSub));
    for (const k of parentKids()) {
      const pages = pagesOf(k).filter(({ p }) => p && typeof p.id === 'string' && p.id);
      if (!pages.length) continue;
      box.appendChild(mk('h5', '', nameOf(k)));
      for (const { p } of pages) {
        const id = p.id, row = mk('div', 'rw-trow rw-orow'), lab = mk('span', 'rw-tlab', String(p.title || id));
        const out = mk('span', 'rw-msg');
        out.setAttribute('role', 'status');
        row.dataset.page = id;
        lab.id = 'rwOpenL_' + id;
        // the state that stays: a tick and «Ανοιχτό από τον γονιό» (focusable by script, so focus is not lost after the tap)
        const done = () => {
          const st = mk('span', 'rw-oopen');
          st.innerHTML = ico('tick', { size: 18 }) + '<span>' + esc(TXT.oIsOpen) + '</span>';
          st.tabIndex = -1;
          row.replaceChildren(lab, st, out);
          return st;
        };
        if (inKid(k, () => R().chapterOpen(id))) { done(); box.appendChild(row); continue; }
        const b = btn(TXT.oOpen, 'rw-obtn');
        b.id = 'rwOpen_' + id;
        b.setAttribute('aria-describedby', lab.id);
        let armed = null;
        const disarm = () => { clearTimeout(armed); armed = null; b.textContent = TXT.oOpen; b.classList.remove('armed'); };
        b.onclick = () => {
          if (!armed) { b.textContent = TXT.oSure; b.classList.add('armed'); armed = setTimeout(disarm, ARM_MS); return; }
          disarm();
          if (!inKid(k, () => { R().openChapter(id); return R().chapterOpen(id); })) return;
          done().focus();
          msg(out, TXT.oDone);
        };
        row.append(lab, b, out);
        box.appendChild(row);
      }
    }
  }

  function backup(box) {
    box.appendChild(mk('h4', '', TXT.bTitle));
    box.appendChild(mk('p', 'rw-psub', TXT.bSub));
    const make = btn(TXT.bMake), mout = mk('p', 'rw-msg'), codeWrap = mk('div', 'rw-code');
    mout.setAttribute('role', 'status');
    make.onclick = () => {
      codeWrap.textContent = '';
      const code = R().exportAll();
      if (typeof code !== 'string' || !code) return msg(mout, TXT.bMakeFail, true);
      msg(mout, '');
      const ta = mk('textarea', 'rw-ta'), lab = mk('label', 'rw-field', TXT.bCodeLabel), copy = btn(TXT.bCopy);
      ta.id = 'rwCode'; ta.readOnly = true; ta.rows = 4; ta.value = code; ta.spellcheck = false;
      lab.htmlFor = 'rwCode';
      const fallback = () => { ta.focus(); ta.select(); ta.setSelectionRange(0, ta.value.length); msg(mout, TXT.bSelected); };   // iOS needs the range
      copy.onclick = () => {
        try {
          if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
            navigator.clipboard.writeText(code).then(() => msg(mout, TXT.bCopied), fallback);
          } else fallback();
        } catch (e) { fallback(); }
      };
      codeWrap.append(lab, ta, copy);
    };
    const rlab = mk('label', 'rw-field', TXT.bRestoreLabel), rta = mk('textarea', 'rw-ta'), restore = btn(TXT.bRestore);
    rta.id = 'rwRestore'; rta.rows = 4; rta.spellcheck = false; rta.autocomplete = 'off';
    rlab.htmlFor = 'rwRestore';
    const rout = mk('p', 'rw-msg'), confirm = btn(TXT.bConfirm, 'rw-confirm');
    rout.setAttribute('role', 'status');
    confirm.hidden = true;
    let pending = null;   // the exact code that was previewed; editing the box drops it
    // W12 F5 (record 9 item 5): what a family import skipped, from Rewards' `skipped` (the classes with no child here, the
    // stores of no class), as one more sentence; '' when nothing was skipped (and in anonymous mode, which skips nothing)
    const skippedLine = r => {
      const sk = Array.isArray(r && r.skipped) ? r.skipped.filter(x => x && typeof x === 'object') : [];
      const labels = [...new Set(sk.filter(x => x.track).map(x => trackName(x.track)))], orphans = sk.some(x => !x.track);
      return labels.length || orphans ? ' ' + TXT.bSkipped(labels, orphans) : '';
    };
    const reset = () => { pending = null; confirm.hidden = true; };
    rta.addEventListener('input', () => { reset(); msg(rout, ''); });
    restore.onclick = () => {
      reset();
      const pre = R().previewImport(rta.value);
      if (!pre.ok) return msg(rout, pre.error, true);
      if (!pre.changed.length) return msg(rout, TXT.bPreview(0) + ' ' + TXT.bNothing + skippedLine(pre));
      pending = rta.value;
      msg(rout, TXT.bPreview(pre.changed.length) + skippedLine(pre));
      confirm.hidden = false;
      confirm.focus();
    };
    confirm.onclick = () => {
      if (pending === null) return;
      const res = R().importCode(pending);
      reset();
      if (!res.ok) return msg(rout, res.error, true);
      msg(rout, TXT.bDone(res.changed.length) + skippedLine(res));
      render();
      syncForms();
    };
    box.append(make, mout, codeWrap, rlab, rta, restore, rout, confirm);
  }

  // The family account card (engine/sync.js, loaded by RewardsUI.loadSync), right after the weekly notes and before «Πού
  // είναι η τάξη», only while the panel is open and sync is on. Signed out: the one sign-in form of the parent area, for the
  // sync and the schedule alike (decision 7; no sign-up, no reset link); signed in: the account, the sync state and sign
  // out. Rebuilt only when that mode changes, so what the parent typed survives the renders a sync triggers. The password is
  // read once on submit, the field is emptied at once, and it is never stored, logged or put in a URL (the form posts
  // nowhere: its inputs have no name, and submit is handled here). After sign-in or sign-out the schedule cards follow
  // through schedState (their mode changed).
  // Round 4 (R2, W3-9): the card signs in and out through NoosAuth (engine/auth.js) and reloads the hub itself, so the page
  // never runs with a pin of another account (engine/store.js); W8 replaces this card.
  const SY_ERR = { empty: 'syEmpty', credentials: 'syBad', network: 'syNet', removed: 'syRemoved' };
  const reload = () => { try { location.reload(); } catch (e) { /* no location */ } };
  // The sign-in form, built into `card` (ids rwSyncH, rwSyncExp, rwSyncEmail, rwSyncPass, rwSyncShow, rwSyncGo, rwSyncOut).
  function syncOut(card, st) {
    const P = 'rwSync';
    const h = mk('h4', '', TXT.syInTitle), exp = mk('p', 'rw-msg err', st.expired ? TXT.syExpired : '');
    h.id = P + 'H'; h.tabIndex = -1; exp.id = P + 'Exp';
    const form = mk('form', 'rw-syform'), email = mk('input'), pass = mk('input'), le = mk('label', 'rw-field', TXT.syEmail), lp = mk('label', 'rw-field', TXT.syPass);
    form.method = 'post'; form.noValidate = true;
    Object.assign(email, { type: 'email', id: P + 'Email', autocomplete: 'username', spellcheck: false, inputMode: 'email' });
    email.setAttribute('autocapitalize', 'none');
    Object.assign(pass, { type: 'password', id: P + 'Pass', autocomplete: 'current-password', spellcheck: false });
    pass.setAttribute('autocapitalize', 'none');
    le.htmlFor = P + 'Email'; lp.htmlFor = P + 'Pass';
    const show = btn(TXT.syShow, 'rw-syshow'), row = mk('div', 'rw-sypass');
    show.id = P + 'Show'; show.setAttribute('aria-pressed', 'false'); show.setAttribute('aria-controls', P + 'Pass');
    const hide = () => { pass.type = 'password'; show.setAttribute('aria-pressed', 'false'); show.textContent = TXT.syShow; };
    show.onclick = () => { if (pass.type === 'password') { pass.type = 'text'; show.setAttribute('aria-pressed', 'true'); show.textContent = TXT.syHide; } else hide(); };
    row.append(pass, show);
    const go = mk('button', 'rw-pbtn rw-confirm', TXT.sySignIn), out = mk('p', 'rw-msg');
    go.type = 'submit'; go.id = P + 'Go'; out.id = P + 'Out'; out.setAttribute('role', 'status');
    form.addEventListener('submit', async e => {
      e.preventDefault();
      if (go.disabled || !window.NoosAuth) return;
      const mail = email.value;
      let pw = pass.value;
      pass.value = ''; hide();
      go.disabled = true; go.textContent = TXT.syBusy; msg(out, '');
      let r = null;
      try { r = await window.NoosAuth.signIn(mail, pw, { remember: true }); } catch (err) { r = null; }
      pw = '';
      if (r && r.ok) { reload(); return; }
      go.disabled = false; go.textContent = TXT.sySignIn;
      msg(out, TXT[SY_ERR[r && r.error] || 'syOther'], true);
      pass.focus();
    });
    form.append(le, email, lp, row, go, out);
    card.append(h, mk('p', 'rw-psub', TXT.syInSub), exp, form);
  }
  function syncIn(card) {
    const h = mk('h4', '', TXT.syTitle), as = mk('p', 'rw-psub rw-syas'), line = mk('p', 'rw-msg'), retry = btn(TXT.syRetry), out = btn(TXT.syOut);
    h.id = 'rwSyncH'; h.tabIndex = -1; as.id = 'rwSyncAs'; line.id = 'rwSyncState'; line.setAttribute('role', 'status');
    retry.id = 'rwSyncRetry'; out.id = 'rwSyncSignOut';
    retry.onclick = () => { if (window.Sync) window.Sync.sync(); };
    out.onclick = async () => {
      out.disabled = true;
      try { if (window.NoosAuth) await window.NoosAuth.signOut(); } catch (e) { console.error(e); }
      reload();
    };
    card.append(h, as, line, retry, out);
  }
  // Round 4 (W8): in family mode the card is the account card (acctIn) in «Λογαριασμός» (#rwAcctSec), after «Τα παιδιά
  // μου»; signed out it is the same sign-in form. Without a family profile it stays round 3's card after the weekly notes.
  function syncCard() {
    const host = document.getElementById('rwParent'), S = window.Sync, fam = famMode();
    let card = document.getElementById('rwSync');
    const st = S && pState.open && host && host.dataset.state === 'open' ? S.state() : null;
    if (!st || st.status === 'off') { if (card) card.remove(); acctShow(); return; }
    const mode = st.status === 'signedIn' ? 'in' : 'out';
    if (!card || card.dataset.mode !== mode) {
      const fresh = mk('div', 'rw-pcard rw-sync');
      fresh.id = 'rwSync'; fresh.dataset.mode = mode;
      if (mode === 'in') { if (fam) acctIn(fresh); else syncIn(fresh); } else syncOut(fresh, st);
      const sec = fam ? document.getElementById('rwAcctSec') : null, weeks = document.getElementById('rwWeeks');
      if (card) card.replaceWith(fresh);
      else if (sec) sec.insertBefore(fresh, document.getElementById('rwAdmin'));
      else if (weeks) weeks.after(fresh); else host.appendChild(fresh);
      card = fresh;
    }
    acctShow();
    if (mode === 'in') {
      const mail = st.email || '', as = fam ? mail : TXT.syAs(mail), bad = st.sync === 'failed';
      const text = st.family === 'none' ? TXT.syNoFam : bad ? TXT.syFail : st.sync === 'saved' ? TXT.sySaved : TXT.syWait;
      const a = document.getElementById('rwSyncAs'), line = document.getElementById('rwSyncState');
      if (fam) { if (a.dataset.mail !== mail || !a.firstChild) { a.dataset.mail = mail; a.innerHTML = ico('mail', { size: 20 }) + '<span>' + esc(mail) + '</span>'; } }
      else if (a.textContent !== as) a.textContent = as;
      if (line.textContent !== text || line.classList.contains('err') !== bad) lineMsg(line, text, bad);
      document.getElementById('rwSyncRetry').hidden = !bad;
    } else {
      const exp = document.getElementById('rwSyncExp'), text = st.expired ? TXT.syExpired : '';
      if (exp.textContent !== text) exp.textContent = text;
    }
  }

  // «Πού είναι η τάξη» (#rwSched): a two-part switch of the kids (one kid's card shown at a time, the hub's kid first), then
  // one card per kid with catalog subjects, rebuilt on every render; each subject a part with its cover colour on the left
  // edge. The mode follows cloud sync (schedMode):
  //   device  sync off (empty sync-config.js) or not booted: the class plan card, below.
  //   signin  sync on, signed out: the same device card, pointing to the family account card above (its one sign-in form).
  //   edit    signed in: the schedule editor (round 2 brief, section 8), below.
  // Device card, one part per subject: with a schedule (Rewards.kidSubjects) it names the class's current unit, lists the
  // units unlocked on this device with «Κλείδωσε ξανά» each, and offers «Ξεκλείδωσε το επόμενο» for the upcoming unit (every
  // page of the unit); without one it says so, with a hint to set it (visible only here: the kid sees all of that subject's
  // chapters, as before). One tap each (easily undone); the hub re-renders at once.
  // Editor, one part per subject: the arrows around the current unit (one unit each way; from no schedule forward is the
  // first unit), its chapter label and title (or «Χωρίς πρόγραμμα»), the test date field of each page of the current unit
  // (dateRow: the kid store's testDates, as in the test dates card), a native select of every unit, with «Χωρίς πρόγραμμα»
  // only while none is set (a schedule row is never deleted), the units unlocked ahead of the class with «Κλείδωσε ξανά»
  // and «Ξεκλείδωσε το επόμενο» for the upcoming unit, as on the device card (the kid store's `unlocked`, which sync carries
  // to the other signed-in devices; the class position does not move). A schedule change goes to Sync.setSchedule, which writes the device copy at once and starts a cycle,
  // and the hub re-renders at once. Under the parts, the card's state line (schedLines): saved, waiting to sync, or failed
  // with «Δοκίμασε τώρα».
  // Status nodes are reused across rebuilds so they are announced. Focus moves to the control that undoes the tap (device)
  // or stays on the control used (editor); a render from elsewhere (a pull) puts it back on the element with the same id.
  const planMsgs = new Map();    // kid key -> the card's action status node
  const planLines = new Map();   // kid key -> the editor's state line
  let planFocus = null;          // set by a tap: ids to try after the rebuild, in order (the first enabled one present)
  let schedBuilt = null;         // the mode the cards were last built in
  let pKid = null;               // the kid whose card the switch shows
  function schedMode() {
    const S = window.Sync, st = S && typeof S.state === 'function' && typeof S.setSchedule === 'function' ? S.state() : null;
    return !st || st.status === 'off' ? 'device' : st.status === 'signedIn' ? 'edit' : 'signin';
  }
  // A unit's base page (the page whose id is the unit) in kid `k`.
  const unitPage = (k, u) => pagesOf(k).map(x => x.p).find(x => String(x.id) === u) || null;
  // A unit's name in the editor: its base page's chapter label and title.
  function unitLabel(k, u) {
    const p = unitPage(k, u);
    return p ? (p.ch ? String(p.ch) + ': ' : '') + String(p.title || u) : u;
  }
  function focusFirst(ids) {
    for (const id of ids) { const e = id && document.getElementById(id); if (e && !e.disabled) { e.focus(); return; } }
  }
  // The two-part kid switch of «Πού είναι η τάξη» (two kids or more with subjects); it only shows the other kid's card.
  function kidSwitch(box, kids) {
    let sw = document.getElementById('rwSchedKid');
    if (kids.length < 2) { if (sw) sw.remove(); return; }
    if (!sw) {
      sw = mk('div', 'rw-kidsw');
      sw.id = 'rwSchedKid';
      sw.setAttribute('role', 'group'); sw.setAttribute('aria-label', TXT.kidSwitch);
      sw.style.setProperty('--n', String(kids.length));
      for (const k of kids) {
        const b = mk('button', 'rw-kidsw-b', String(k.grade || k.key));
        b.type = 'button'; b.dataset.kid = String(k.key);
        b.onclick = () => { pKid = k.key; paintSwitch(); };
        sw.appendChild(b);
      }
      const h = box.querySelector('h4');
      if (h) h.after(sw); else box.prepend(sw);
    }
    paintSwitch();
  }
  function paintSwitch() {
    document.querySelectorAll('#rwSchedKid button[data-kid]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.kid === pKid)));
    document.querySelectorAll('#rwSched .rw-plancard').forEach(c => { c.hidden = c.id !== 'rwPlan_' + pKid; });
  }
  // The class unit's place in the subject («Κεφάλαιο 2 από 3»), drawn.
  function posPart(e) {
    const list = e && e.active && Array.isArray(e.units) ? e.units : [], i = list.indexOf(e && e.current);
    if (i < 0) return null;
    const s = mk('span', 'rw-cppos');
    s.setAttribute('role', 'img'); s.setAttribute('aria-label', TXT.cpPos(i + 1, list.length));
    s.innerHTML = '<span class="hub-bar" aria-hidden="true"><i style="width:' + Math.round((i + 1) / list.length * 100) + '%"></i></span><b>' + esc(TXT.countOf(i + 1, list.length)) + '</b>';
    return s;
  }
  function planCards(c) {
    const box = document.getElementById('rwSched');
    if (!box) return;
    const mode = schedMode(), act = document.activeElement;
    const keep = act && act.id && act.closest && act.closest('.rw-plancard') ? act.id : null;
    schedBuilt = mode;
    const withSubs = parentKids().filter(k => subsOf(k).length);
    if (!withSubs.some(k => k.key === pKid)) pKid = withSubs.length ? withSubs[0].key : null;
    kidSwitch(box, withSubs);
    for (const k of parentKids()) {
      const cid = 'rwPlan_' + k.key, subs = subsOf(k);
      let card = document.getElementById(cid);
      if (!subs.length) { if (card) card.remove(); planMsgs.delete(k.key); planLines.delete(k.key); continue; }
      const st = inKid(k, () => c.rw.kidSubjects(window.CATALOG, window.PLAN, k.key, c.rw.kidStore(k.key).unlocked));
      const names = new Map(pagesOf(k).map(({ p }) => [String(p.id), String(p.title || p.id)]));
      const name = id => names.get(id) || id;
      if (!card) { card = mk('div', 'rw-pcard rw-plancard'); card.id = cid; }
      card.dataset.mode = mode;
      if (card.parentElement !== box) box.appendChild(card);
      let out = planMsgs.get(k.key);
      if (!out) { out = mk('p', 'rw-msg'); out.setAttribute('role', 'status'); planMsgs.set(k.key, out); }
      const h = mk('h4', '', TXT.cpTitle(nameOf(k)));
      h.tabIndex = -1; h.id = cid + '_h';
      card.replaceChildren(h, mk('p', 'rw-psub', mode === 'edit' ? TXT.spSub : mode === 'signin' ? TXT.spInHint(famMode()) : TXT.cpSub));
      for (const s of subs) {
        const e = own(st.subjects, s.key) ? st.subjects[s.key] : null, sid = cid + '_' + s.key, part = mk('div', 'rw-cpsubj');
        const head = mk('div', 'rw-cphead'), pos = posPart(e);
        part.id = sid;
        part.style.setProperty('--subj', coverOf(s));
        head.appendChild(mk('h5', '', String(s.name || s.key)));
        if (pos) head.appendChild(pos);
        part.appendChild(head);
        card.appendChild(part);
        if (mode === 'edit' && e) { editPart(part, c, k, s, e, sid, h, name); continue; }
        if (!e || !e.active) { part.appendChild(mk('p', 'rw-psub rw-cphint', TXT.cpNone)); continue; }
        part.appendChild(mk('p', 'rw-cpnow', TXT.cpNow(name(e.current))));
        unlockedPart(part, k, s, e, sid, h, out, name, TXT.cpMine);
      }
      card.appendChild(out);
      if (mode === 'edit') {
        let line = planLines.get(k.key);
        if (!line) { line = mk('p', 'rw-msg'); line.setAttribute('role', 'status'); planLines.set(k.key, line); }
        line.id = cid + '_state';
        const retry = btn(TXT.syRetry);
        retry.id = cid + '_retry'; retry.hidden = true;
        retry.onclick = () => { if (window.Sync) window.Sync.sync(); };
        card.append(line, retry);
      }
    }
    paintSwitch();
    schedLines();
    if (planFocus) { const f = planFocus; planFocus = null; focusFirst(f); }
    else if (keep && document.activeElement !== document.getElementById(keep)) focusFirst([keep]);
  }
  // The units after the class unit that are unlocked (the kid store's `unlocked`), under the heading `head`, each with
  // «Κλείδωσε ξανά»; then the upcoming unit with «Ξεκλείδωσε το επόμενο».
  function unlockedPart(box, k, s, e, sid, h, out, name, head) {
    const units = unitsIn(s, e), state = u => e.states[units.get(u)[0]];
    const mine = [...units.keys()].filter(u => u !== e.current && state(u) === 'current');   // unlocked ahead of the class
    if (mine.length) box.appendChild(mk('p', 'rw-week-wh', head));
    for (const u of mine) {
      const row = mk('div', 'rw-trow'), lock = tbtn('lock', TXT.cpLock);
      lock.id = sid + '_lock_' + u;
      lock.setAttribute('aria-label', TXT.cpLockOf(name(u)));
      lock.onclick = () => {
        let changed = false;
        for (const id of units.get(u)) changed = inKid(k, () => R().lockPage(k.key, id)) || changed;
        if (changed) msg(out, TXT.cpClosed(name(u)));
        planFocus = [sid + '_next', sid + '_fwd', h.id];
        render();
      };
      row.append(mk('span', 'rw-tlab', name(u)), lock);
      box.appendChild(row);
    }
    const up = [...units.keys()].find(u => state(u) === 'upcoming');
    if (up === undefined) return;
    const is = mk('p', 'rw-psub', TXT.cpNextIs(name(up))), go = tbtn('play', TXT.cpNext);
    is.id = sid + '_nextis'; go.id = sid + '_next';
    go.setAttribute('aria-describedby', is.id);
    go.onclick = () => {
      let changed = false;
      for (const id of units.get(up)) changed = inKid(k, () => R().unlockPage(k.key, id)) || changed;
      if (changed) msg(out, TXT.cpOpened(name(up)));
      planFocus = [sid + '_lock_' + up, h.id];
      render();
    };
    box.append(is, go);
  }
  // One subject of the editor (see planCards). `e` is the subject's kidSubjects entry (units listed even when inactive).
  function editPart(box, c, k, s, e, sid, h, name) {
    const sname = String(s.name || s.key), list = Array.isArray(e.units) ? e.units : [];
    const cur = e.active && list.includes(e.current) ? e.current : null, i = cur ? list.indexOf(cur) : -1;
    const prevU = i > 0 ? list[i - 1] : null, nextU = i + 1 < list.length ? list[i + 1] : null;
    const now = mk('p', 'rw-cpnow rw-spnow');
    now.id = sid + '_now';
    if (cur) {   // textContent is unitLabel: «Κεφάλαιο 2: Μίγματα»
      const p = unitPage(k, cur);
      now.append(mk('span', 'rw-spch', p && p.ch ? String(p.ch) + ': ' : ''), mk('b', '', p ? String(p.title || cur) : cur));
    } else now.textContent = TXT.spNone;
    const nav = mk('div', 'rw-spnav'), back = ibtn('back', prevU ? TXT.spBackTo(unitLabel(k, prevU), sname) : TXT.spPrev);
    const fwd = ibtn('chevron-right', nextU ? TXT.spFwdTo(unitLabel(k, nextU), sname) : TXT.spNext);
    const lab = mk('label', 'rw-field', TXT.spPick(sname)), sel = mk('select', 'rw-spsel');
    back.id = sid + '_back'; fwd.id = sid + '_fwd'; sel.id = sid + '_pick'; lab.htmlFor = sel.id;
    back.disabled = !prevU; fwd.disabled = !nextU;
    const go = (u, ids) => {
      // round 4: the cloud schedule is per child (Sync.setSchedule takes the child id; record 6.3): the child of this card
      const ch = k.child || null;
      if (ch && window.Sync && typeof window.Sync.setSchedule === 'function') window.Sync.setSchedule(ch.id, s.key, u);
      planFocus = ids;
      render();   // the kid's notebooks and units follow at once
    };
    back.onclick = () => { if (prevU) go(prevU, [back.id, fwd.id, sel.id, h.id]); };
    fwd.onclick = () => { if (nextU) go(nextU, [fwd.id, back.id, sel.id, h.id]); };
    const opt = (value, text) => { const o = mk('option', '', text); o.value = value; return o; };
    if (!cur) sel.appendChild(opt('', TXT.spPickNone));
    for (const u of list) sel.appendChild(opt(u, unitLabel(k, u)));
    sel.value = cur || '';
    sel.onchange = () => { if (sel.value && sel.value !== cur) go(sel.value, [sel.id, h.id]); };
    nav.append(back, now, fwd);
    box.appendChild(nav);
    if (cur) {
      const pages = new Map(pagesOf(k).map(({ p }) => [String(p.id), p]));
      for (const id of unitsIn(s, e).get(cur) || []) {
        const p = pages.get(id), row = p ? dateRow(k, p, c, 'rwTS_', TXT.spTest(name(id))) : null;
        if (row) box.appendChild(row);
      }
    }
    box.append(lab, sel);
    if (cur) unlockedPart(box, k, s, e, sid, h, planMsgs.get(k.key), name, TXT.cpAhead);
  }
  // The editor cards' state lines: per kid, failed (with «Δοκίμασε τώρα») while an edit waits and the last cycle failed,
  // waiting while an edit waits, saved once the kid has a schedule in the device copy and nothing waits; empty otherwise.
  function schedLines() {
    if (schedBuilt !== 'edit' || !window.Sync || !R()) return;
    const st = window.Sync.state();
    for (const k of parentKids()) {
      const line = planLines.get(k.key), retry = document.getElementById('rwPlan_' + k.key + '_retry');
      if (!line || !line.isConnected) continue;
      const cache = inKid(k, () => R().scheduleCache()) || { kids: {} };
      const kc = own(cache.kids, k.key) ? cache.kids[k.key] : {}, es = Object.keys(kc).map(x => kc[x]);
      const wait = es.some(x => x.pending), bad = wait && st.sync === 'failed';
      const text = bad ? TXT.spFail : wait ? TXT.spWait : es.length ? TXT.spSaved : '';
      if (line.textContent !== text || line.classList.contains('err') !== bad) lineMsg(line, text, bad);
      if (retry) retry.hidden = !bad;
    }
  }
  // A sync state change while the panel is open: the cards are rebuilt when the mode changed (sign-in, sign-out, expiry),
  // else only the state lines follow.
  function schedState() {
    const host = document.getElementById('rwParent');
    if (!pState.open || !host || host.dataset.state !== 'open') return;
    if (schedMode() !== schedBuilt) { render(); return; }
    schedLines();
  }

  // A section of the parent area with its heading (as «Πού είναι η τάξη»).
  function pSection(id, title) {
    const sec = mk('section', 'rw-sched rw-sec'), h = mk('h4', 'rw-schedh', title);
    sec.id = id; h.id = id + 'H';
    sec.setAttribute('aria-labelledby', h.id);
    sec.appendChild(h);
    return sec;
  }
  // «Λογαριασμός» shows while it holds the card or the admin link.
  function acctShow() {
    const sec = document.getElementById('rwAcctSec');
    if (sec) sec.hidden = !(document.getElementById('rwSync') || document.getElementById('rwAdmin'));
  }
  function parentView(c) {
    const host = document.getElementById('rwParent');
    if (!host) return;
    const built = host.dataset.state, fam = famMode();
    if (!pState.open) {
      // round 4 (W8, AD33): a family opens it with the PIN, a device without a family profile with the 2 s hold
      const kind = fam ? 'pin' : 'hold';
      if (built === 'gate' && host.dataset.gate === kind) return;
      host.textContent = ''; host.className = 'rw-parent'; host.dataset.state = 'gate'; host.dataset.gate = kind;
      if (kind === 'pin') pinEntry(host); else gate(host);
      return;
    }
    // round 4: the cards of one child (family mode) are rebuilt for another when the chosen child changes while open
    // (a chip, or the top bar's switch)
    const pk = parentKids(), forWho = fam ? (pk[0] ? bidOf(pk[0]) : '-') : '';
    if (built !== 'open' || (host.dataset.for || '') !== forWho) {
      if (built === 'open') { planMsgs.clear(); planLines.clear(); }
      host.textContent = ''; host.className = 'rw-parent open'; host.dataset.state = 'open'; host.dataset.for = forWho;
      const cv = fam ? pk[0] : curView();
      pKid = cv ? cv.key : null;
      const head = mk('div', 'rw-phead'), h = mk('h3', '', TXT.pTitle), close = btn(TXT.pClose, 'rw-pclose');
      h.id = 'rwPTitle'; h.tabIndex = -1;
      close.onclick = () => {
        pState.open = false; pChild = null; planMsgs.clear(); planLines.clear();
        [kidsMsg, acctMsg].forEach(m => { if (m) msg(m, ''); });
        render();
        const g = host.querySelector('.rw-gate'); if (g) g.focus();
      };
      head.append(h, close);
      const weeks = mk('div', 'rw-weeks'), sched = mk('section', 'rw-sched'), jarBox = mk('div', 'rw-pcard'), tBox = mk('div', 'rw-pcard'), bBox = mk('div', 'rw-pcard');
      const oBox = mk('div', 'rw-pcard');
      oBox.id = 'rwOpen';
      weeks.id = 'rwWeeks'; sched.id = 'rwSched'; bBox.id = 'rwBackup';
      const sh = mk('h4', 'rw-schedh', fam ? TXT.schedFam : TXT.schedTitle);
      sh.id = 'rwSchedH';
      sched.setAttribute('aria-labelledby', sh.id);
      sched.appendChild(sh);
      // Each block is independent: one that throws must not take the others down.
      step(() => jarSettings(jarBox));
      step(() => testDates(tBox, c));
      step(() => openCard(oBox));
      step(() => backup(bBox));
      if (fam) {
        // brief 10.7, mockup 07: the child chips, «Ρυθμός», the chosen child's cards, the family's cards, «Τα παιδιά μου»,
        // «Λογαριασμός» (the account card, put in by syncCard, and the admin link)
        const chips = mk('div', 'rw-chips');
        chips.id = 'rwKidChips';
        chips.setAttribute('role', 'group'); chips.setAttribute('aria-label', TXT.kidSwitch);
        const kidsSec = pSection('rwKidsSec', TXT.kTitle), acct = pSection('rwAcctSec', TXT.acTitle);
        step(() => adminLink(acct));
        host.append(head, chips, sched, weeks, tBox, oBox, jarBox, bBox, kidsSec, acct);
      } else host.append(head, weeks, sched, jarBox, tBox, oBox, bBox);
    }
    // Live parts follow every render; the forms keep what the parent typed.
    step(() => weeklyNotes(document.getElementById('rwWeeks'), c));
    step(() => planCards(c));
    step(giveState);
    if (fam) step(() => { const b = document.getElementById('rwKidChips'), k = document.getElementById('rwKidsSec'); if (b) kidChips(b); if (k) kidsCard(k); });
    step(syncCard);
  }

  /* ---------- teacher view (route A): ?view=teacher keeps it on this device, ?view=family or the exit link turns it off ---------- */
  const VIEW_KEY = 'noos_view', GRADE_KEY = 'noos_view_grade';
  function viewMode() {
    let q = null;
    try { q = new URLSearchParams(location.search).get('view'); } catch (e) { /* no location */ }
    if (q === 'teacher') sSet(VIEW_KEY, 'teacher');
    else if (q === 'family') sDel(VIEW_KEY);
    return q === 'teacher' || (q !== 'family' && sGet(VIEW_KEY) === 'teacher');
  }
  const TEACH = viewMode();

  // Intro, chapter list from the catalog, grade picker; one grade's notebooks shown at a time (titles, no progress). No
  // tabs, no stars, streak, mission, album, badges, jar, parent area or sound.
  function teacherView() {
    const kids = catKids(), panel = panelEl('books');   // every grade, with or without a family profile
    if (!panel) return;
    blocks(kids);
    document.body.classList.add('hub-teach');
    document.querySelectorAll('#rwParent,.hub-tip').forEach(e => e.remove());
    selectTab('books', false);
    const top = document.getElementById('hubWho');
    if (top && !top.querySelector('.hub-title')) top.innerHTML = '<span class="hub-title">' + esc(TXT.appName) + '</span>';
    let pick = document.getElementById('rwTPick');
    if (!pick) {
      const covers = kids.flatMap(k => subsOf(k).map(s => {
        const titles = (Array.isArray(s.pages) ? s.pages : []).map(p => esc(p.title || '')).join(', ');
        return '<li><b>' + esc(k.grade || k.key) + ', ' + esc(s.name || '') + ':</b> ' + titles + '</li>';
      }));
      const box = mk('section', 'teach');
      box.id = 'rwTeach';
      box.setAttribute('aria-labelledby', 'rwTeachH');
      box.innerHTML = '<h2 id="rwTeachH">' + esc(TXT.teachTitle) + '</h2>'
        + '<p>' + esc(TXT.teachWhat) + '</p><p>' + esc(TXT.teachDo) + '</p>'
        + '<h3>' + esc(TXT.teachCovers) + '</h3><ul class="teach-ch">' + covers.join('') + '</ul>'
        + '<p>' + esc(TXT.teachStore) + '</p><p>' + esc(TXT.teachShared) + '</p>'
        + '<p class="teach-exit"><a href="?view=family">' + esc(TXT.teachExit) + '</a></p>';
      pick = mk('div', 'teach-pick');
      pick.id = 'rwTPick';
      pick.setAttribute('role', 'group');
      pick.setAttribute('aria-label', TXT.teachPick);
      for (const k of kids) {
        const b = mk('button', '', String(k.grade || k.key));
        b.type = 'button';
        b.dataset.kid = k.key;
        b.onclick = () => { sSet(GRADE_KEY, k.key); render(); };
        pick.appendChild(b);
      }
      panel.prepend(box, pick);
    }
    for (const k of kids) {
      const host = panel.querySelector('.hub-kid[data-kid="' + k.key + '"]');
      if (host) setHTML(host, booksHTML(k, null, null));
    }
    const keys = kids.map(k => k.key);
    let cur = sGet(GRADE_KEY);
    if (keys.indexOf(cur) < 0) cur = keys[0];
    showKid(cur);
    pick.querySelectorAll('button[data-kid]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.kid === cur)));
  }

  /* ---------- pure helpers of the per-subject schedule (round 2 brief, section 7), kept with their tests ---------- */
  // Pure. Done pages for review, weakest first: a null (never played) score first, then the lowest score; ties keep `ids` order.
  function reviewOrder(ids, score) {
    const s = new Map(ids.map(id => [id, score(id)]));
    const key = v => (typeof v === 'number' && Number.isFinite(v) ? v : -1);
    return ids.slice().sort((a, b) => key(s.get(a)) - key(s.get(b)));
  }
  // Pure. The blocks for one kid from a planState result and the kid's catalog page ids (in catalog order). Only ids with a
  // catalog page are shown; hidden pages are in no list; `rest` holds catalog pages missing from the plan (shown as today).
  // Not used by the hub since the per-subject layout (subjectBlocks); kept, with its tests (decision 9 of 18 Nov).
  function planBlocks(st, ids, score) {
    const P = st || {}, has = new Set(ids), S = P.states || {};
    const keep = list => (Array.isArray(list) ? list : []).filter(id => has.has(id));
    return { now: keep(P.current), review: reviewOrder(keep(P.done), score), soon: keep(P.upcoming), rest: ids.filter(id => !own(S, id)) };
  }
  // Pure. A catalog subject's units with a state in its kidSubjects entry `e`: Map unitId -> [pageId, ...], both in catalog
  // order. A page's unit is its `unit` when that is one of e.units (as planSubjects reads it), else its own id; a page
  // without a state (or already taken by an earlier subject, as `seen` records) is skipped.
  function unitsIn(s, e, seen) {
    const out = new Map(), units = e && Array.isArray(e.units) ? e.units : [], S = e && e.states ? e.states : {};
    for (const p of s && Array.isArray(s.pages) ? s.pages : []) {
      const id = String(p && p.id);
      if (!own(S, id) || (seen && seen.has(id))) continue;
      if (seen) seen.add(id);
      const u = units.includes(p.unit) ? p.unit : id;
      if (!out.has(u)) out.set(u, []);
      out.get(u).push(id);
    }
    return out;
  }
  // Pure. The per-subject blocks for one kid from a Rewards.kidSubjects result `ps`, the kid's catalog entry `k` and a page
  // score (0..1, null when never played):
  //   now:    one group per subject with a schedule, in catalog order: {key, units: [{unit, ids}], go}: the subject's current
  //           units (the class unit and any unlocked on the device), each with its pages, in catalog order; `go` is the first
  //           of those pages whose score is below 1 (unfinished), else null
  //   review: the pages of done units across subjects, weakest first (reviewOrder; ties keep catalog order)
  //   soon:   one teaser per subject with an upcoming unit: {key, unit, id}, `id` the unit's first page; hidden units: nothing
  //   rest:   the keys of the subjects without a schedule
  // The hub uses `review` for «Επανάληψη»; the notebooks and «Τετράδια» read the same states from `ps` directly.
  function subjectBlocks(ps, k, score) {
    const subs = ps && ps.subjects && typeof ps.subjects === 'object' ? ps.subjects : {};
    const out = { now: [], review: [], soon: [], rest: [] }, seen = new Set(), done = [];
    for (const s of k && Array.isArray(k.subjects) ? k.subjects : []) {
      const e = s && own(subs, s.key) ? subs[s.key] : null;
      if (!e || !e.active) { out.rest.push(s && s.key); continue; }
      const units = unitsIn(s, e, seen), state = u => e.states[units.get(u)[0]], cur = [];
      for (const [unit, ids] of units) {
        if (state(unit) === 'current') cur.push({ unit, ids });
        else if (state(unit) === 'done') done.push(...ids);
      }
      if (cur.length) {
        const go = cur.flatMap(x => x.ids).find(id => !(score(id) >= 1));
        out.now.push({ key: s.key, units: cur, go: go === undefined ? null : go });
      }
      const up = [...units.keys()].find(u => state(u) === 'upcoming');
      if (up !== undefined) out.soon.push({ key: s.key, unit: up, id: units.get(up)[0] });
    }
    out.review = reviewOrder(done, score);
    return out;
  }

  // Cloud sync on the hub: sync-config.js is requested once; with a URL and key, engine/sync.js boots (and pulls when a
  // session exists). A pull that changed stores or the schedule re-renders the hub; every other sync event refreshes the
  // family account card and the schedule cards' state (schedState: a rebuild only when signing in or out changed their mode).
  let syncAsked = false;
  function syncLoad() {
    if (syncAsked || !UI() || typeof UI().loadSync !== 'function') return;
    syncAsked = true;
    UI().loadSync(true, S => {
      S.on(ev => { if (ev && ev.type === 'pulled') render(); else { step(syncCard); step(schedState); } });
      step(syncCard);   // the panel may be open already
      step(schedState);
      // round 4 (record 12, I6): the admin metrics' device writers (engine/stats.js, W9) follow sync from here
      step(() => { const st = window.NoosStats; if (st && typeof st.attach === 'function') st.attach({ sync: S, store: NSt(), rewards: R(), auth: window.NoosAuth || null, manifest: window.NOOS_MANIFEST || null }); });
    });
  }

  // Without the reward layer: «Τετράδια» with titles only, as the hub showed tiles before without it.
  function plainView() {
    blocks(kidsOf());
    for (const k of kidsOf()) {
      const host = document.querySelector('#panelBooks .hub-kid[data-kid="' + bidOf(k) + '"]');
      if (host) setHTML(host, booksHTML(k, null, null));
    }
    const v = curView();
    showKid(v ? bidOf(v) : null);
    selectTab('books', false);
  }

  function render() {
    step(shell);
    if (TEACH) { step(teacherView); return; }   // no jar, level, stars, streak, quest, album, badges, parent area or sound
    const rw = R();
    if (!rw) { step(plainView); return; }
    if (staleNow()) return;   // another account took this device: engine/rewards.js asks for a reload; nothing more here
    step(pinActive);
    step(syncLoad);
    step(() => { if (window.Sync) window.Sync.touch(); });   // a parent's change (jar, test date, unlock, restore): push soon
    const pick = pickDue() && !pPeek;
    step(() => pickView(pick));
    let c = null;
    step(() => { c = context(rw); });
    if (!c) return;
    const v = curView(), views = kidsOf();
    step(() => blocks(views));
    step(() => rw.usePlan(window.PLAN, window.CATALOG));   // before the countdowns: they fall back to the plan's test date (testDateFor)
    step(() => whoView(v));
    if (!pick) step(() => jarView(c));   // before the badge walls, so a helper badge shows at once; never under «Ποιος παίζει;»
    for (const k of views) step(() => inKid(k, () => {
      let ps = null;
      step(() => { const ks = rw.kidStore(k.key); ps = rw.kidSubjects(window.CATALOG, window.PLAN, k.key, ks && ks.unlocked); });   // `unlocked` read as is, planSubjects checks it
      if (!ps) return;
      const score = id => pageScore(c, id);
      step(() => todayView(k, c, ps, score));
      step(() => booksView(k, c, ps));
      step(() => awardsView(k, c));
    }));
    step(() => inKid(v, () => chips(c, v ? v.key : null)));   // after the quests: a finished mission's bonus star counts at once
    step(() => showKid(v ? bidOf(v) : null));
    step(soundOnce);
    step(() => parentView(c));
    step(() => inKid(v, () => planHintView(c, v)));
  }

  window.Hub = { render, esc, TXT, teacher: () => TEACH, context, reviewOrder, planBlocks, pathLevel, stepSay, questModel, todayView, subjectBlocks, selectTab, albumModel, badgeModel,
    views: kidsOf, pickDue, pickHTML, choose };   // context, the block helpers, the views and «Ποιος παίζει;»: for tests
})();
