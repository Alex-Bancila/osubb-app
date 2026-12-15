<!--
  Politica de confidențialitate a aplicației OSUBB: sursa de adevăr pentru pagina /confidentialitate
  și pentru pasul de confirmare de după conectare (#771, ruling L16). Textul versiunii 1.0 a fost
  aprobat de Alex pe 2026-09-27; corecturile versiunii 1.1 (#860), pe 2026-09-29; versiunea 1.2
  (universitatea, ruling R58), aprobată de Alex pe 2026-10-18; versiunea 1.3 (deciziile automate,
  ruling R58, partea a treia), aprobată de Alex pe 2026-10-20; versiunea 1.4 (notificările citite,
  jurnalele de conectare și cine află de semnalele de retenție, #1183), aprobată de Alex pe 2026-11-11;
  versiunea 1.5 (confirmarea mesajului pentru Voluntarii Activi, ruling R66, #1220), aprobată pe 2026-11-12;
  versiunea 1.6 (răspunsurile la formulare și prezența la evenimente, ruling R67, #1236), aprobată de Alex pe 2026-12-03;
  versiunea 1.7 (cine citește răspunsurile la formularele unui grup, ruling R69, #1271), aprobată de Alex pe 2026-12-12;
  versiunea 1.8 (descărcarea răspunsurilor la formulare, ruling R70, #1280), aprobată de Alex pe 2026-12-14;
  versiunea 1.9 (descărcarea evaluărilor de rol, ruling R72, #1287), aprobată de Alex pe 2026-12-15.
  Regula versiunilor: orice schimbare de conținut incrementează „Versiunea” și data, în acest fișier și
  în app/src/screens/privacy/PrivacyNoticeContent.tsx, iar în același pull request o migrație ridică
  în org_settings `privacy_notice_version` la același număr; aplicația cere apoi fiecărui Membru o
  nouă confirmare. Serverul nu cere niciodată o versiune al cărei text aplicația nu îl are.
  Corecturile de formă nu schimbă versiunea.
-->

# Politica de confidențialitate a aplicației OSUBB

**Versiunea 1.9 · în vigoare de la 15.12.2026**

Aplicația OSUBB („app.osubb.ro”) este aplicația internă a Organizației Studenților din Universitatea Babeș-Bolyai (OSUBB). Este folosită doar de membrii organizației, pe bază de invitație, pentru a organiza activitatea de voluntariat: taskuri și puncte, calendarul evenimentelor, anunțuri, formulare și notificări.

Această politică îți spune ce date despre tine ajung în aplicație, de ce, cine le vede, cât le păstrăm și ce drepturi ai. Ți-o prezentăm o singură dată la prima conectare, dar o poți găsi oricând în pagina Profil, iar când vor exista modificări ți-o vom arăta din nou.

## 1. Cine prelucrează datele

Operatorul datelor este organizația Studenților din Universitatea Babeș-Bolyai (OSUBB). Pentru orice întrebare sau cerere legată de datele tale scrie la [it@osubb.ro](mailto:it@osubb.ro). Organizația nu are obligația de a numi un responsabil cu protecția datelor; persoana care răspunde la această adresă este Coordonatorul IT al mandatului în curs.

## 2. Ce date prelucrăm și de unde provin

**Date de identificare și contact.** Numele complet, numărul de telefon și adresa de email, colectate de către Biroul de Conducere prin intermediul bazei de date a voluntarilor sau a formularului de recrutare. Opțional, un pseudonim, pe care îl poți completa tu în Profil.

**Apartenența la organizație.** Rolul (Recrut, Voluntar, Voluntar Activ, Voluntar cu Drept de Vot, BCE, BC, Moderator), statutul de membru (activ/inactiv), data intrării în organizație, universitatea la care studiezi (doar un student UBB poate primi Drept de Vot), grupurile și departamentele din care faci parte, funcțiile de conducere în grupuri și istoricul schimbărilor de rol, cu cine le-a făcut și când.

**Activitatea în aplicație.**

- Taskurile pe care le creezi, le primești sau la care te înscrii;
- Notele și observațiile date de un coordonator la evaluarea unui task;
- Punctele obținute și poziția în clasament;
- Cererile de recunoaștere a muncii; participarea (RSVP) la evenimente;
- Răspunsurile tale la formularele din aplicație, cu rolul pe care îl aveai când ai răspuns; la un formular cu un singur set de răspunsuri, și grupurile din care făceai parte sau pe care le coordonai atunci, și resursa sau anunțul din care l-ai deschis;
- Prezența la evenimente: momentul în care ai introdus codul de prezență, dacă ai trimis formularul evenimentului, punctele primite pentru prezență sau motivul pentru care nu le-ai primit și, dacă ai fost scos din prezență, cine a făcut-o și când; dacă introduci un cod greșit, păstrăm cel mult o oră doar evenimentul și momentul încercării (nu și codul introdus), ca să limităm încercările;
- Anunțurile pe care le-ai citit;
- Confirmarea mesajului pentru Voluntarii Activi;
- Notificările primite în aplicație și preferințele tale de notificare; candidaturile la grupuri;
- Evaluările de rol și rezultatele lor: candidații la promovare și semnalele de retenție.

**Date tehnice.** Dacă activezi notificările pe un dispozitiv, aplicația păstrează abonamentul tehnic al acelui browser (o adresă unică și chei de criptare), pe care numai tu îl vezi și îl poți șterge. Furnizorul nostru de autentificare păstrează jurnale de conectare (data ultimei conectări, adresa IP, tipul de browser). Furnizorul de email păstrează jurnalul emailurilor trimise, inclusiv al rezumatului zilnic opțional pe email (adresa, subiectul, starea livrării, conținutul). Furnizorul de găzduire păstrează jurnale tehnice de acces (adresa IP, pagina cerută).

**Ce nu prelucrăm.** Aplicația nu folosește cookie-uri de urmărire, nu conține instrumente de analiză a comportamentului și nu vinde sau închiriază date nimănui. Nu cerem și nu stocăm parole: conectarea se face printr-un link sau un cod de unică folosință trimis pe email.

## 3. Decizii automate

Aplicația nu schimbă automat rolul nimănui. Nicio regulă nu te promovează și nu te retrogradează singură, nici după trecerea timpului, nici după puncte: orice promovare sau retragere de rol este decizia BC, luată manual.

BC rulează evaluări de rol. O evaluare ia punctele de task primite de membri într-o perioadă aleasă de BC, ține cont doar de membrii care au cel puțin punctajul minim stabilit de BC și calculează din ele un prag de promovare. Pe această bază întocmește două liste pentru BC și Moderator: candidații la promovare (Voluntari intrați în organizație până la o dată limită stabilită de BC, care ating pragul) și semnalele de retenție (Voluntari Activi și Voluntari cu Drept de Vot care rămân sub prag sau sub punctajul minim). Un Voluntar poate apărea drept candidat la promovare și între evaluări, în clipa în care punctele lui ating pragul în vigoare. Dacă universitatea înregistrată pentru un Voluntar cu Drept de Vot se schimbă într-una care nu este Universitatea Babeș-Bolyai, un semnal de retenție apare imediat, pentru că Dreptul de Vot îl pot avea doar studenții UBB.

Aceste liste sunt doar informații pentru BC, care decide singur ce face cu ele. Despre ele tu nu primești nicio notificare: notificările merg doar la BC și la Moderator, iar cele despre semnalele de retenție și la membrii BCE care sunt responsabili ai Adunării Generale. Dacă BC îți schimbă rolul, primești o notificare despre noul rol. Poți cere oricând ca o promovare (sau lipsa ei) să fie verificată de o persoană, scriind BC-ului sau la [it@osubb.ro](mailto:it@osubb.ro).

## 4. Cine vede datele tale în organizație

Vizibilitatea depinde de rol, exact ca în organizație:

- **Orice membru** vede numele și pseudonimul tău, rolul, data intrării în organizație, universitatea, grupurile din care faci parte, și te poate vedea în clasament, dacă rolul lui permite clasamentul.
- **Coordonatorii grupurilor tale** văd taskurile tale din acele grupuri, evaluările și punctele aferente, candidaturile și cererile tale.
- **Cei care gestionează un eveniment, un anunț sau o resursă** văd răspunsurile date acolo la un formular cu răspunsuri separate, cât timp formularul rămâne pe el; cei care gestionează un eveniment văd și cine a fost prezent.
- **Coordonatorii grupului căruia îi aparține un formular**, și cei ai grupurilor de deasupra lui, văd toate răspunsurile la acel formular, inclusiv după ce nu mai este folosit sau după ce a fost arhivat.
- **BC, BCE și Moderatorul** văd toate taskurile, evaluările și punctele, participarea (RSVP) și prezența la evenimente și datele de contact (email, telefon); **BC și Moderatorul** văd în plus toate răspunsurile la formulare, candidaturile și cererile din toate grupurile, istoricul rolurilor, confirmările acestei politici și confirmările mesajului pentru Voluntarii Activi.

Cine vede răspunsurile la un formular le poate și descărca, într-un fișier Excel: numele celor care au răspuns, rolul lor de atunci, data și răspunsurile lor. BC, BCE și Moderatorul pot adăuga în fișier emailul și telefonul.

BC și Moderatorul pot descărca, tot într-un fișier Excel, o evaluare de rol încheiată: valorile cu care a fost rulată, clasamentul, cu numele, rolul de atunci, punctele și locul fiecăruia, și candidații la promovare și semnalele de retenție, cu deciziile luate de atunci. Fișierul unei evaluări pentru Adunarea Generală îi cuprinde doar pe Voluntarii cu Drept de Vot. BC și Moderatorul pot adăuga în fișier emailul și telefonul.

Numai tu îți vezi notificările, preferințele și dispozitivele abonate la notificări. Răspunsurile tale și prezența ta le vezi oricând.

## 5. Cine ne ajută să prelucrăm datele (persoane împuternicite)

Nu transmitem datele niciunui terț pentru scopurile lui. Folosim următorii furnizori, fiecare pe baza unui acord de prelucrare a datelor:

| Furnizor             | Ce face pentru noi                                                                                      | Unde sunt datele                                                                                                                                                       |
| -------------------- | ------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Supabase, Inc.**   | baza de date, autentificarea, funcțiile aplicației, copiile de siguranță                                | Frankfurt, Germania (UE)                                                                                                                                               |
| **Resend, Inc.**     | trimiterea emailurilor de invitație, conectare și schimbare a adresei, și a rezumatului zilnic opțional | trimitere din Irlanda (UE); jurnalele emailurilor sunt stocate în SUA, în baza Cadrului UE–SUA privind confidențialitatea datelor și a clauzelor contractuale standard |
| **Cloudflare, Inc.** | găzduirea și livrarea aplicației în browser                                                             | rețea globală; jurnale tehnice de acces conform acordului de prelucrare al Cloudflare                                                                                  |

## 6. Cât păstrăm datele

- **Cât ești membru:** toate datele de mai sus, pentru funcționarea aplicației.
- **Notificările din aplicație:** cele citite se șterg la 90 de zile după ce le-ai primit; cele necitite rămân până le citești.
- **Răspunsurile la formulare:** rămân și după ce formularul nu mai este folosit (de exemplu după ștergerea anunțului pe care se afla); de atunci, în afară de tine, le văd doar coordonatorii grupului căruia îi aparține formularul, BC și Moderatorul. Doar BC și Moderatorul le pot șterge definitiv. Un răspuns trimis nu se mai poate modifica.
- **Fișierele descărcate (răspunsuri la formulare și evaluări de rol):** sunt copii făcute în clipa descărcării, în afara aplicației, așa că nimic din ce se schimbă după aceea nu ajunge la ele, nici ștergerea unui răspuns, a unui formular sau a contului tău. Cine descarcă un astfel de fișier îl păstrează doar cât are nevoie de el, nu îl transmite în afara organizației și îl șterge apoi.
- **După încheierea calității de membru:** contul devine inactiv și nu te mai poți conecta. Numele, rolurile, taskurile și punctele rămân în istoricul organizației, pentru raportări și aniversări, conform hotărârii organizației. Poți cere oricând ștergerea completă (secțiunea 7).
- **Jurnale tehnice:** rândurile interne de livrare a notificărilor push se șterg după 7 zile; jurnalul emailurilor la Resend se păstrează 30 de zile; jurnalele de conectare ale Supabase se păstrează 7 zile, inclusiv după ștergerea contului; jurnalele de acces ale Cloudflare se păstrează conform politicilor Cloudflare. Toate acestea servesc securității.
- **Abonamentele push:** până le dezactivezi tu sau până browserul le invalidează.
- **Copii de siguranță:** copii zilnice ale bazei de date, păstrate 7 zile.

## 7. Drepturile tale

Ai dreptul:

- **de acces** — să afli ce date avem despre tine și să primești o copie;
- **de rectificare** — pseudonimul, telefonul și culoarea avatarului le schimbi singur în Profil; adresa de email o schimbi din Profil cu confirmare pe ambele adrese; numele complet îl corectează BC la cererea ta;
- **la ștergere** — ștergerea contului și a tuturor datelor tale, inclusiv din istoric; ștergerea modifică retroactiv totalurile istorice ale grupurilor, ceea ce organizația acceptă;
- **la restricționarea prelucrării** și **la opoziție** față de prelucrările bazate pe interes legitim;
- **la portabilitate** — să primești datele furnizate de tine într-un format uzual;
- **de a-ți retrage consimțământul** pentru notificările push, oricând, din Profil sau din setările browserului, fără a afecta restul;
- **de a nu face obiectul unei decizii exclusiv automate** — vezi secțiunea 3;

Trimite orice cerere la [it@osubb.ro](mailto:it@osubb.ro) de pe adresa ta de email din aplicație.

## 8. Cum protejăm datele

Accesul este exclusiv pe bază de invitație; nu există înregistrare publică. Conectarea se face fără parolă, printr-un link sau cod de unică folosință care expiră repede. Fiecare interogare a bazei de date este filtrată după rolul tău (reguli de securitate la nivel de rând), astfel încât aplicația nu poate livra un rând pe care nu ai dreptul să îl vezi. Traficul este criptat (HTTPS), notificările push sunt criptate de la capăt la capăt, iar accesul administrativ la furnizori este protejat cu autentificare în doi pași. Copiile de siguranță sunt zilnice.

## 9. Stocare locală în browser

Aplicația păstrează în memoria browserului tău sesiunea de conectare, adresa de email pentru care ai cerut un link de conectare (cât timp linkul este valabil) și câteva preferințe (tema, vederea calendarului și a clasamentului, dacă notificările sunt pornite pe acel dispozitiv). Nu folosim cookie-uri de urmărire și nu cerem acordul pentru cookie-uri, pentru că nu există unele care să aibă nevoie de el. Datele membrilor nu sunt stocate în browser pentru folosire offline.

## 10. Modificări

Când schimbăm această politică, publicăm noua versiune în aplicație, cu numărul și data ei, și îți cerem să confirmi că ai citit-o la următoarea conectare. Confirmarea ta (versiunea și momentul) este păstrată și vizibilă pentru BC și Moderator, ca dovadă că ai fost informat; ea nu este un consimțământ și nu schimbă nimic din datele tale.

---

_Versiunea 1.9 — 15.12.2026. Secțiunea „Cine vede datele tale” spune că BC și Moderatorul pot descărca evaluările de rol într-un fișier, iar secțiunea „Cât păstrăm datele” spune că și aceste copii rămân în afara aplicației._

_Versiunea 1.8 — 14.12.2026. Secțiunea „Cine vede datele tale” spune că răspunsurile la formulare pot fi descărcate într-un fișier, iar secțiunea „Cât păstrăm datele” spune ce se întâmplă cu aceste copii._

_Versiunea 1.7 — 12.12.2026. Secțiunea „Cine vede datele tale” adaugă coordonatorii grupului căruia îi aparține un formular, iar secțiunea „Cât păstrăm datele” spune cine vede răspunsurile după ce formularul nu mai este folosit._

_Versiunea 1.6 — 03.12.2026. Secțiunea „Ce date prelucrăm” adaugă răspunsurile la formulare și prezența la evenimente; secțiunea „Cine vede datele tale” spune cine le vede, iar secțiunea „Cât păstrăm datele” spune ce se întâmplă cu răspunsurile după ce un formular nu mai este folosit._

_Versiunea 1.5 — 12.11.2026. Secțiunea „Ce date prelucrăm” adaugă confirmarea mesajului pentru Voluntarii Activi, iar secțiunea „Cine vede datele tale” spune că BC și Moderatorul văd aceste confirmări._

_Versiunea 1.4 — 11.11.2026. Secțiunea „Cât păstrăm datele” spune cât se păstrează notificările citite (90 de zile) și jurnalele de conectare (7 zile, inclusiv după ștergerea contului); secțiunea „Decizii automate” spune cine primește notificările despre semnalele de retenție._

_Versiunea 1.3 — 20.10.2026. Secțiunea „Decizii automate” nu mai descrie o regulă automată de promovare: nimic nu schimbă automat rolul nimănui, iar evaluările de rol sunt liste pentru BC._

_Versiunea 1.2 — 18.10.2026. Adaugă universitatea la care studiezi, vizibilă oricărui membru._

_Versiunea 1.1 — 02.10.2026. Corectează textul după aplicația de la lansare: pseudonimul, promovarea la Voluntar Activ decisă de BC, evaluările de rol, rezumatul zilnic pe email și cine vede ce date._

_Versiunea 1.0 — aprobată pe 27.09.2026. Prima versiune, înlocuită de versiunea 1.1 înainte de lansare._
