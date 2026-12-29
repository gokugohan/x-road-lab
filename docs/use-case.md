# Use Case: Checking Documents at the Source

> [!NOTE]
> This use case describes a demonstration. All data is fictional, and the benefits are expectations, not measured results. It is not an official publication of any institution.

## The Problem

Maria applies for a driver's license. DNTT must know that her identity card is valid and belongs to her, but only DNRN can confirm it. Without a connection between the two, DNTT must rely on the document Maria presents, or ask her or DNRN for proof. This takes time, and a false or canceled document may not be noticed.

## The Solution

DNTT asks DNRN directly through X-Road:

1. The officer enters the card number, full name and date of birth.
2. DNTT's Security Server signs the question and sends it encrypted to DNRN's Security Server.
3. DNRN's Security Server checks that DNTT is allowed to ask.
4. DNRN checks its register and answers: valid or not, and whether the details match.
5. The officer sees the answer and continues with the application.

This confirms only the document. The applicant must still pass the driving tests before DNTT issues a license. For the whole process, see [A Driver's License With Fewer Papers](use-case-drivers-license.md).

## One Step Further: A Company Transport License

The same connection can answer a bigger question. When a company applies for a transport license, DNTT asks three institutions:

| Institution | Question |
| --- | --- |
| SERVE (simulation) | Is the company active, and may this person represent it? |
| Tax Authority (simulation) | Does the company have tax debts? |
| DNRN | Is the representative's identity card valid? |

The application is ready to license only if all three confirm. If one says no, DNTT sees which one. To set it up, see [Company Transport License](transport-license.md).

## How Data Is Protected

- Each institution keeps its own data. There is no shared database.
- Each institution decides who may ask, service by service.
- The answer contains only what is needed. The Tax Authority does not say how much a company owes.
- Both sides keep a signed record of each exchange.

## Expected Benefits

| For | Benefit |
| --- | --- |
| Citizens and companies | Fewer papers and fewer visits |
| Officers | An answer from the source while the applicant waits |
| Institutions | Fewer false documents accepted, and proof of every check |
| Government | One secure connection that new services can reuse |

## What a Real Pilot Should Measure

- Time to process an application, before and after
- Documents and visits required from each applicant
- Number of checks, and how many find a problem
- Availability and response time of the service

## What Is Needed to Make It Real

- A legal basis for sharing the data
- An agreement between the institutions
- Real connections to their information systems
- Production servers, see [Production System Requirements](../README.md#production-system-requirements)
- An institution with the authority to lead

## Inspiration

[The Tunduk Story](https://x-road.global/xroad-case-studies-library/2026/5/4/the-tunduk-story-how-kyrgyzstan-built-a-digital-nation-on-an-open-source-backbone) tells how Kyrgyzstan built its national data exchange on X-Road. An early success connected the procurement portal to the tax service and replaced one paper certificate. By mid-2025, 185 public and commercial institutions were using the platform.
