import type { ReactNode } from 'react';

/**
 * The Privacy Notice as the app shows it (#771, ruling L16), both on
 * `/confidentialitate` and in the Privacy Acknowledgement step after sign-in.
 *
 * `docs/legal/politica-de-confidentialitate.md` is the source of truth; this is
 * its copy. A pull request that changes the text changes both files and bumps
 * the version and date in both — `privacy-notice.test.tsx` fails while the
 * words, the version, the date or a section heading here differ from the
 * document.
 *
 * The same pull request moves `org_settings` `privacy_notice_version` to the
 * same number by migration (#860), so the server never asks for a version this
 * bundle cannot show; every Member is then asked to acknowledge it again. An
 * app older than the server's version (a tab left open across a Release)
 * offers a reload instead — see `PrivacyGate`.
 */
export const PRIVACY_NOTICE_VERSION = '1.9';
/** The effective date as the document writes it (dd.mm.yyyy). */
export const PRIVACY_NOTICE_DATE = '15.12.2026';
export const PRIVACY_NOTICE_TITLE =
  'Politica de confidențialitate a aplicației OSUBB';

const DATE_TIME = PRIVACY_NOTICE_DATE.split('.').reverse().join('-');
const CONTACT_EMAIL = 'it@osubb.ro';

const PROCESSORS = [
  {
    name: 'Supabase, Inc.',
    role: 'baza de date, autentificarea, funcțiile aplicației, copiile de siguranță',
    location: 'Frankfurt, Germania (UE)',
  },
  {
    name: 'Resend, Inc.',
    role: 'trimiterea emailurilor de invitație, conectare și schimbare a adresei, și a rezumatului zilnic opțional',
    location:
      'trimitere din Irlanda (UE); jurnalele emailurilor sunt stocate în SUA, în baza Cadrului UE–SUA privind confidențialitatea datelor și a clauzelor contractuale standard',
  },
  {
    name: 'Cloudflare, Inc.',
    role: 'găzduirea și livrarea aplicației în browser',
    location:
      'rețea globală; jurnale tehnice de acces conform acordului de prelucrare al Cloudflare',
  },
] as const;

function Section({
  number,
  title,
  children,
}: {
  number: number;
  title: string;
  children: ReactNode;
}) {
  const id = `confidentialitate-${number}`;
  return (
    <section aria-labelledby={id} className="space-y-4">
      <h2
        id={id}
        className="flex gap-2.5 text-lg leading-snug font-bold tracking-tight text-foreground sm:text-xl"
      >
        <span className="shrink-0 text-primary tabular-nums">{number}.</span>{' '}
        <span className="text-balance">{title}</span>
      </h2>
      {children}
    </section>
  );
}

/** A definition-style lead-in: "Date tehnice." */
function Term({ children }: { children: ReactNode }) {
  return <strong className="font-semibold text-foreground">{children}</strong>;
}

function List({ children }: { children: ReactNode }) {
  return (
    <ul className="list-disc space-y-2.5 ps-5 marker:text-muted-foreground">
      {children}
    </ul>
  );
}

function ContactLink() {
  return (
    <a
      href={`mailto:${CONTACT_EMAIL}`}
      className="font-medium text-foreground underline decoration-primary/50 underline-offset-4 transition-colors hover:decoration-primary"
    >
      {CONTACT_EMAIL}
    </a>
  );
}

/**
 * The processors as a table from `sm` up; below it each row stacks, and the
 * column name rides on the cell as a CSS label (so the text stays the
 * document's), with no horizontal scroll at 375 px.
 */
function ProcessorTable() {
  const cell =
    'px-4 py-3 align-top max-sm:block max-sm:p-0 max-sm:before:mb-0.5 max-sm:before:block max-sm:before:text-xs max-sm:before:font-medium max-sm:before:text-muted-foreground max-sm:before:content-[attr(data-label)]';
  return (
    <div className="overflow-hidden rounded-lg border">
      <table
        aria-label="Persoane împuternicite"
        className="w-full border-collapse text-left text-sm leading-6 max-sm:block"
      >
        <thead className="bg-muted text-xs text-muted-foreground max-sm:sr-only">
          <tr>
            <th scope="col" className="px-4 py-2.5 font-semibold sm:w-[9.5rem]">
              Furnizor
            </th>
            <th scope="col" className="px-4 py-2.5 font-semibold sm:w-[34%]">
              Ce face pentru noi
            </th>
            <th scope="col" className="px-4 py-2.5 font-semibold">
              Unde sunt datele
            </th>
          </tr>
        </thead>
        <tbody className="max-sm:block">
          {PROCESSORS.map((processor) => (
            <tr
              key={processor.name}
              className="border-t max-sm:block max-sm:space-y-2 max-sm:px-4 max-sm:py-3.5 max-sm:first:border-t-0"
            >
              <th
                scope="row"
                className="px-4 py-3 align-top font-semibold text-foreground max-sm:block max-sm:p-0 max-sm:text-[0.9375rem]"
              >
                {processor.name}
              </th>
              <td data-label="Ce face pentru noi" className={cell}>
                {processor.role}
              </td>
              <td data-label="Unde sunt datele" className={cell}>
                {processor.location}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** The notice text: its title, version line, the ten sections and the closing line. */
export function PrivacyNoticeContent() {
  return (
    <article className="space-y-10 text-base leading-7 text-foreground">
      <header className="space-y-5">
        <div className="space-y-2">
          <h1 className="text-2xl leading-tight font-extrabold tracking-tight text-balance sm:text-3xl">
            {PRIVACY_NOTICE_TITLE}
          </h1>
          <p className="text-sm text-muted-foreground">
            Versiunea {PRIVACY_NOTICE_VERSION} · în vigoare de la{' '}
            <time dateTime={DATE_TIME}>{PRIVACY_NOTICE_DATE}</time>
          </p>
        </div>
        <p>
          Aplicația OSUBB („app.osubb.ro”) este aplicația internă a Organizației
          Studenților din Universitatea Babeș-Bolyai (OSUBB). Este folosită doar
          de membrii organizației, pe bază de invitație, pentru a organiza
          activitatea de voluntariat: taskuri și puncte, calendarul
          evenimentelor, anunțuri, formulare și notificări.
        </p>
        <p>
          Această politică îți spune ce date despre tine ajung în aplicație, de
          ce, cine le vede, cât le păstrăm și ce drepturi ai. Ți-o prezentăm o
          singură dată la prima conectare, dar o poți găsi oricând în pagina
          Profil, iar când vor exista modificări ți-o vom arăta din nou.
        </p>
      </header>

      <Section number={1} title="Cine prelucrează datele">
        <p>
          Operatorul datelor este organizația Studenților din Universitatea
          Babeș-Bolyai (OSUBB). Pentru orice întrebare sau cerere legată de
          datele tale scrie la <ContactLink />. Organizația nu are obligația de
          a numi un responsabil cu protecția datelor; persoana care răspunde la
          această adresă este Coordonatorul IT al mandatului în curs.
        </p>
      </Section>

      <Section number={2} title="Ce date prelucrăm și de unde provin">
        <p>
          <Term>Date de identificare și contact.</Term> Numele complet, numărul
          de telefon și adresa de email, colectate de către Biroul de Conducere
          prin intermediul bazei de date a voluntarilor sau a formularului de
          recrutare. Opțional, un pseudonim, pe care îl poți completa tu în
          Profil.
        </p>
        <p>
          <Term>Apartenența la organizație.</Term> Rolul (Recrut, Voluntar,
          Voluntar Activ, Voluntar cu Drept de Vot, BCE, BC, Moderator),
          statutul de membru (activ/inactiv), data intrării în organizație,
          universitatea la care studiezi (doar un student UBB poate primi Drept
          de Vot), grupurile și departamentele din care faci parte, funcțiile de
          conducere în grupuri și istoricul schimbărilor de rol, cu cine le-a
          făcut și când.
        </p>
        <div className="space-y-2.5">
          <p>
            <Term>Activitatea în aplicație.</Term>
          </p>
          <List>
            <li>
              Taskurile pe care le creezi, le primești sau la care te înscrii;
            </li>
            <li>
              Notele și observațiile date de un coordonator la evaluarea unui
              task;
            </li>
            <li>Punctele obținute și poziția în clasament;</li>
            <li>
              Cererile de recunoaștere a muncii; participarea (RSVP) la
              evenimente;
            </li>
            <li>
              Răspunsurile tale la formularele din aplicație, cu rolul pe care
              îl aveai când ai răspuns; la un formular cu un singur set de
              răspunsuri, și grupurile din care făceai parte sau pe care le
              coordonai atunci, și resursa sau anunțul din care l-ai deschis;
            </li>
            <li>
              Prezența la evenimente: momentul în care ai introdus codul de
              prezență, dacă ai trimis formularul evenimentului, punctele
              primite pentru prezență sau motivul pentru care nu le-ai primit
              și, dacă ai fost scos din prezență, cine a făcut-o și când; dacă
              introduci un cod greșit, păstrăm cel mult o oră doar evenimentul
              și momentul încercării (nu și codul introdus), ca să limităm
              încercările;
            </li>
            <li>Anunțurile pe care le-ai citit;</li>
            <li>Confirmarea mesajului pentru Voluntarii Activi;</li>
            <li>
              Notificările primite în aplicație și preferințele tale de
              notificare; candidaturile la grupuri;
            </li>
            <li>
              Evaluările de rol și rezultatele lor: candidații la promovare și
              semnalele de retenție.
            </li>
          </List>
        </div>
        <p>
          <Term>Date tehnice.</Term> Dacă activezi notificările pe un
          dispozitiv, aplicația păstrează abonamentul tehnic al acelui browser
          (o adresă unică și chei de criptare), pe care numai tu îl vezi și îl
          poți șterge. Furnizorul nostru de autentificare păstrează jurnale de
          conectare (data ultimei conectări, adresa IP, tipul de browser).
          Furnizorul de email păstrează jurnalul emailurilor trimise, inclusiv
          al rezumatului zilnic opțional pe email (adresa, subiectul, starea
          livrării, conținutul). Furnizorul de găzduire păstrează jurnale
          tehnice de acces (adresa IP, pagina cerută).
        </p>
        <p>
          <Term>Ce nu prelucrăm.</Term> Aplicația nu folosește cookie-uri de
          urmărire, nu conține instrumente de analiză a comportamentului și nu
          vinde sau închiriază date nimănui. Nu cerem și nu stocăm parole:
          conectarea se face printr-un link sau un cod de unică folosință trimis
          pe email.
        </p>
      </Section>

      <Section number={3} title="Decizii automate">
        <p>
          Aplicația nu schimbă automat rolul nimănui. Nicio regulă nu te
          promovează și nu te retrogradează singură, nici după trecerea
          timpului, nici după puncte: orice promovare sau retragere de rol este
          decizia BC, luată manual.
        </p>
        <p>
          BC rulează evaluări de rol. O evaluare ia punctele de task primite de
          membri într-o perioadă aleasă de BC, ține cont doar de membrii care au
          cel puțin punctajul minim stabilit de BC și calculează din ele un prag
          de promovare. Pe această bază întocmește două liste pentru BC și
          Moderator: candidații la promovare (Voluntari intrați în organizație
          până la o dată limită stabilită de BC, care ating pragul) și semnalele
          de retenție (Voluntari Activi și Voluntari cu Drept de Vot care rămân
          sub prag sau sub punctajul minim). Un Voluntar poate apărea drept
          candidat la promovare și între evaluări, în clipa în care punctele lui
          ating pragul în vigoare. Dacă universitatea înregistrată pentru un
          Voluntar cu Drept de Vot se schimbă într-una care nu este
          Universitatea Babeș-Bolyai, un semnal de retenție apare imediat,
          pentru că Dreptul de Vot îl pot avea doar studenții UBB.
        </p>
        <p>
          Aceste liste sunt doar informații pentru BC, care decide singur ce
          face cu ele. Despre ele tu nu primești nicio notificare: notificările
          merg doar la BC și la Moderator, iar cele despre semnalele de retenție
          și la membrii BCE care sunt responsabili ai Adunării Generale. Dacă BC
          îți schimbă rolul, primești o notificare despre noul rol. Poți cere
          oricând ca o promovare (sau lipsa ei) să fie verificată de o persoană,
          scriind BC-ului sau la <ContactLink />.
        </p>
      </Section>

      <Section number={4} title="Cine vede datele tale în organizație">
        <p>Vizibilitatea depinde de rol, exact ca în organizație:</p>
        <List>
          <li>
            <Term>Orice membru</Term> vede numele și pseudonimul tău, rolul,
            data intrării în organizație, universitatea, grupurile din care faci
            parte, și te poate vedea în clasament, dacă rolul lui permite
            clasamentul.
          </li>
          <li>
            <Term>Coordonatorii grupurilor tale</Term> văd taskurile tale din
            acele grupuri, evaluările și punctele aferente, candidaturile și
            cererile tale.
          </li>
          <li>
            <Term>
              Cei care gestionează un eveniment, un anunț sau o resursă
            </Term>{' '}
            văd răspunsurile date acolo la un formular cu răspunsuri separate,
            cât timp formularul rămâne pe el; cei care gestionează un eveniment
            văd și cine a fost prezent.
          </li>
          <li>
            <Term>Coordonatorii grupului căruia îi aparține un formular</Term>,
            și cei ai grupurilor de deasupra lui, văd toate răspunsurile la acel
            formular, inclusiv după ce nu mai este folosit sau după ce a fost
            arhivat.
          </li>
          <li>
            <Term>BC, BCE și Moderatorul</Term> văd toate taskurile, evaluările
            și punctele, participarea (RSVP) și prezența la evenimente și datele
            de contact (email, telefon); <Term>BC și Moderatorul</Term> văd în
            plus toate răspunsurile la formulare, candidaturile și cererile din
            toate grupurile, istoricul rolurilor, confirmările acestei politici
            și confirmările mesajului pentru Voluntarii Activi.
          </li>
        </List>
        <p>
          Cine vede răspunsurile la un formular le poate și descărca, într-un
          fișier Excel: numele celor care au răspuns, rolul lor de atunci, data
          și răspunsurile lor. BC, BCE și Moderatorul pot adăuga în fișier
          emailul și telefonul.
        </p>
        <p>
          BC și Moderatorul pot descărca, tot într-un fișier Excel, o evaluare
          de rol încheiată: valorile cu care a fost rulată, clasamentul, cu
          numele, rolul de atunci, punctele și locul fiecăruia, și candidații la
          promovare și semnalele de retenție, cu deciziile luate de atunci.
          Fișierul unei evaluări pentru Adunarea Generală îi cuprinde doar pe
          Voluntarii cu Drept de Vot. BC și Moderatorul pot adăuga în fișier
          emailul și telefonul.
        </p>
        <p>
          Numai tu îți vezi notificările, preferințele și dispozitivele abonate
          la notificări. Răspunsurile tale și prezența ta le vezi oricând.
        </p>
      </Section>

      <Section
        number={5}
        title="Cine ne ajută să prelucrăm datele (persoane împuternicite)"
      >
        <p>
          Nu transmitem datele niciunui terț pentru scopurile lui. Folosim
          următorii furnizori, fiecare pe baza unui acord de prelucrare a
          datelor:
        </p>
        <ProcessorTable />
      </Section>

      <Section number={6} title="Cât păstrăm datele">
        <List>
          <li>
            <Term>Cât ești membru:</Term> toate datele de mai sus, pentru
            funcționarea aplicației.
          </li>
          <li>
            <Term>Notificările din aplicație:</Term> cele citite se șterg la 90
            de zile după ce le-ai primit; cele necitite rămân până le citești.
          </li>
          <li>
            <Term>Răspunsurile la formulare:</Term> rămân și după ce formularul
            nu mai este folosit (de exemplu după ștergerea anunțului pe care se
            afla); de atunci, în afară de tine, le văd doar coordonatorii
            grupului căruia îi aparține formularul, BC și Moderatorul. Doar BC
            și Moderatorul le pot șterge definitiv. Un răspuns trimis nu se mai
            poate modifica.
          </li>
          <li>
            <Term>
              Fișierele descărcate (răspunsuri la formulare și evaluări de rol):
            </Term>{' '}
            sunt copii făcute în clipa descărcării, în afara aplicației, așa că
            nimic din ce se schimbă după aceea nu ajunge la ele, nici ștergerea
            unui răspuns, a unui formular sau a contului tău. Cine descarcă un
            astfel de fișier îl păstrează doar cât are nevoie de el, nu îl
            transmite în afara organizației și îl șterge apoi.
          </li>
          <li>
            <Term>După încheierea calității de membru:</Term> contul devine
            inactiv și nu te mai poți conecta. Numele, rolurile, taskurile și
            punctele rămân în istoricul organizației, pentru raportări și
            aniversări, conform hotărârii organizației. Poți cere oricând
            ștergerea completă (secțiunea 7).
          </li>
          <li>
            <Term>Jurnale tehnice:</Term> rândurile interne de livrare a
            notificărilor push se șterg după 7 zile; jurnalul emailurilor la
            Resend se păstrează 30 de zile; jurnalele de conectare ale Supabase
            se păstrează 7 zile, inclusiv după ștergerea contului; jurnalele de
            acces ale Cloudflare se păstrează conform politicilor Cloudflare.
            Toate acestea servesc securității.
          </li>
          <li>
            <Term>Abonamentele push:</Term> până le dezactivezi tu sau până
            browserul le invalidează.
          </li>
          <li>
            <Term>Copii de siguranță:</Term> copii zilnice ale bazei de date,
            păstrate 7 zile.
          </li>
        </List>
      </Section>

      <Section number={7} title="Drepturile tale">
        <p>Ai dreptul:</p>
        <List>
          <li>
            <Term>de acces</Term> — să afli ce date avem despre tine și să
            primești o copie;
          </li>
          <li>
            <Term>de rectificare</Term> — pseudonimul, telefonul și culoarea
            avatarului le schimbi singur în Profil; adresa de email o schimbi
            din Profil cu confirmare pe ambele adrese; numele complet îl
            corectează BC la cererea ta;
          </li>
          <li>
            <Term>la ștergere</Term> — ștergerea contului și a tuturor datelor
            tale, inclusiv din istoric; ștergerea modifică retroactiv totalurile
            istorice ale grupurilor, ceea ce organizația acceptă;
          </li>
          <li>
            <Term>la restricționarea prelucrării</Term> și{' '}
            <Term>la opoziție</Term> față de prelucrările bazate pe interes
            legitim;
          </li>
          <li>
            <Term>la portabilitate</Term> — să primești datele furnizate de tine
            într-un format uzual;
          </li>
          <li>
            <Term>de a-ți retrage consimțământul</Term> pentru notificările
            push, oricând, din Profil sau din setările browserului, fără a
            afecta restul;
          </li>
          <li>
            <Term>de a nu face obiectul unei decizii exclusiv automate</Term> —
            vezi secțiunea 3;
          </li>
        </List>
        <p>
          Trimite orice cerere la <ContactLink /> de pe adresa ta de email din
          aplicație.
        </p>
      </Section>

      <Section number={8} title="Cum protejăm datele">
        <p>
          Accesul este exclusiv pe bază de invitație; nu există înregistrare
          publică. Conectarea se face fără parolă, printr-un link sau cod de
          unică folosință care expiră repede. Fiecare interogare a bazei de date
          este filtrată după rolul tău (reguli de securitate la nivel de rând),
          astfel încât aplicația nu poate livra un rând pe care nu ai dreptul să
          îl vezi. Traficul este criptat (HTTPS), notificările push sunt
          criptate de la capăt la capăt, iar accesul administrativ la furnizori
          este protejat cu autentificare în doi pași. Copiile de siguranță sunt
          zilnice.
        </p>
      </Section>

      <Section number={9} title="Stocare locală în browser">
        <p>
          Aplicația păstrează în memoria browserului tău sesiunea de conectare,
          adresa de email pentru care ai cerut un link de conectare (cât timp
          linkul este valabil) și câteva preferințe (tema, vederea calendarului
          și a clasamentului, dacă notificările sunt pornite pe acel
          dispozitiv). Nu folosim cookie-uri de urmărire și nu cerem acordul
          pentru cookie-uri, pentru că nu există unele care să aibă nevoie de
          el. Datele membrilor nu sunt stocate în browser pentru folosire
          offline.
        </p>
      </Section>

      <Section number={10} title="Modificări">
        <p>
          Când schimbăm această politică, publicăm noua versiune în aplicație,
          cu numărul și data ei, și îți cerem să confirmi că ai citit-o la
          următoarea conectare. Confirmarea ta (versiunea și momentul) este
          păstrată și vizibilă pentru BC și Moderator, ca dovadă că ai fost
          informat; ea nu este un consimțământ și nu schimbă nimic din datele
          tale.
        </p>
      </Section>

      <footer className="space-y-2 border-t pt-6 text-sm text-muted-foreground italic">
        <p>
          Versiunea {PRIVACY_NOTICE_VERSION} —{' '}
          <time dateTime={DATE_TIME}>{PRIVACY_NOTICE_DATE}</time>. Secțiunea
          „Cine vede datele tale” spune că BC și Moderatorul pot descărca
          evaluările de rol într-un fișier, iar secțiunea „Cât păstrăm datele”
          spune că și aceste copii rămân în afara aplicației.
        </p>
        <p>
          Versiunea 1.8 — <time dateTime="2026-12-14">14.12.2026</time>.
          Secțiunea „Cine vede datele tale” spune că răspunsurile la formulare
          pot fi descărcate într-un fișier, iar secțiunea „Cât păstrăm datele”
          spune ce se întâmplă cu aceste copii.
        </p>
        <p>
          Versiunea 1.7 — <time dateTime="2026-12-12">12.12.2026</time>.
          Secțiunea „Cine vede datele tale” adaugă coordonatorii grupului căruia
          îi aparține un formular, iar secțiunea „Cât păstrăm datele” spune cine
          vede răspunsurile după ce formularul nu mai este folosit.
        </p>
        <p>
          Versiunea 1.6 — <time dateTime="2026-12-03">03.12.2026</time>.
          Secțiunea „Ce date prelucrăm” adaugă răspunsurile la formulare și
          prezența la evenimente; secțiunea „Cine vede datele tale” spune cine
          le vede, iar secțiunea „Cât păstrăm datele” spune ce se întâmplă cu
          răspunsurile după ce un formular nu mai este folosit.
        </p>
        <p>
          Versiunea 1.5 — <time dateTime="2026-11-12">12.11.2026</time>.
          Secțiunea „Ce date prelucrăm” adaugă confirmarea mesajului pentru
          Voluntarii Activi, iar secțiunea „Cine vede datele tale” spune că BC
          și Moderatorul văd aceste confirmări.
        </p>
        <p>
          Versiunea 1.4 — <time dateTime="2026-11-11">11.11.2026</time>.
          Secțiunea „Cât păstrăm datele” spune cât se păstrează notificările
          citite (90 de zile) și jurnalele de conectare (7 zile, inclusiv după
          ștergerea contului); secțiunea „Decizii automate” spune cine primește
          notificările despre semnalele de retenție.
        </p>
        <p>
          Versiunea 1.3 — <time dateTime="2026-10-20">20.10.2026</time>.
          Secțiunea „Decizii automate” nu mai descrie o regulă automată de
          promovare: nimic nu schimbă automat rolul nimănui, iar evaluările de
          rol sunt liste pentru BC.
        </p>
        <p>
          Versiunea 1.2 — <time dateTime="2026-10-18">18.10.2026</time>. Adaugă
          universitatea la care studiezi, vizibilă oricărui membru.
        </p>
        <p>
          Versiunea 1.1 — <time dateTime="2026-10-02">02.10.2026</time>.
          Corectează textul după aplicația de la lansare: pseudonimul,
          promovarea la Voluntar Activ decisă de BC, evaluările de rol,
          rezumatul zilnic pe email și cine vede ce date.
        </p>
        <p>
          Versiunea 1.0 — aprobată pe{' '}
          <time dateTime="2026-09-27">27.09.2026</time>. Prima versiune,
          înlocuită de versiunea 1.1 înainte de lansare.
        </p>
      </footer>
    </article>
  );
}
