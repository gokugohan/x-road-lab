# Use Case: A Driver's License With Fewer Papers

> [!NOTE]
> This is a proposed scenario. It is not an existing service or an official plan of any institution. The steps marked "today" must be confirmed with DNTT.

## The Problem

João lives in Viqueque and wants his first driver's license. He must pass the driving tests, which prove that he can drive safely. But he must also bring papers and copies that prove things other institutions already know. If one is missing, he has to come back.

The [Balkaun Úniku](https://timorleste.un.org/en/321607-bringing-public-services-closer-people-timor-leste-completes-its-nationwide-balkaun-%C3%BAniku) network brings public services to one counter in all 14 municipalities. Data exchange can complete this work: the citizen goes to one place, and the systems behind the counter ask each other for the facts.

## The Journey

| Step | Today (to be confirmed) | With data exchange |
| --- | --- | --- |
| 1. Apply | João brings originals and copies | He shows his identity card once, at DNTT or, in the future, at the Balkaun Úniku |
| 2. Identity and age | The officer checks the paper | The identity register confirms them |
| 3. Medical fitness | João brings a paper certificate | The health service confirms "fit" or "not fit", with no medical details |
| 4. **Tests** | **João takes the driving tests** | **No change: João takes the same tests** |
| 5. Result | Recorded by DNTT | Recorded once, in DNTT's register |
| 6. License | DNTT issues it | DNTT issues it, without asking for the same papers again |
| 7. Later checks | The police scan the QR code of a new license | The police also see its current status |

## Who Asks Whom

| Asks | Answers | Question |
| --- | --- | --- |
| DNTT | Identity register | Is this card valid, does it belong to him, and is he old enough? |
| DNTT | Health service | Is he medically fit to drive? |
| Police | DNTT | Is this license valid today, and for which vehicles? |

One institution can both ask and answer: DNTT asks about identity, and answers the police.

## At the Roadside

New licenses have a QR code. With [verify.gov.tl](https://timor-leste.gov.tl/?lang=en&n=1&p=49774), launched in June 2026, police and citizens can scan it to confirm that a license is authentic. Data exchange can add what a printed code cannot show: what is true today.

A police officer stops João and scans his license. The police system then asks the other registers through X-Road:

| Question | Who answers | The officer sees |
| --- | --- | --- |
| Is the license valid today, and for this type of vehicle? | DNTT | Valid, expired or suspended, and the categories |
| Is the vehicle registered? | DNTT | Yes or no |
| Is the vehicle reported stolen? | Police register | Yes or no |
| Is there an active order the police must act on? | The responsible authority | "Action needed" or "No action needed" |

The officer does not see João's criminal record, medical details or address. They are not needed to decide whether he may drive. Full criminal records stay limited to investigations, under separate rules.

Rules that protect citizens:

- Only police officers who are signed in and on duty can ask.
- Every check records who asked, when and why.
- Checks are reviewed regularly to find misuse.
- Without a connection, the officer checks the card as today. The driver is not penalized for a system failure.

## What Changes

- **For citizens:** fewer copies and fewer trips. The effort goes into passing the tests.
- **For DNTT:** complete applications, and only applicants who meet the conditions take the tests.
- **For the police:** a false, expired or suspended license is easier to detect.

## What Does Not Change

The tests, the examiners and DNTT's decision. Data exchange confirms facts; it does not decide who can drive. Counters and their staff remain essential, especially for people without internet access or digital skills.

## Where to Start

With the identity check, which this demonstration already shows: see [Checking Documents at the Source](use-case.md). The medical and police checks can follow when those institutions have digital registers and a legal basis to share the answer.

## What to Measure

- Papers and visits for each application
- Time from the application to the license, without the waiting time for the tests
- Applications returned because a paper is missing
- Roadside checks that find a false, expired or suspended license
