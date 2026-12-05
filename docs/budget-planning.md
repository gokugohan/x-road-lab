# Budget Planning for X-Road in Timor-Leste

An indicative 5-year budget, in US dollars, for introducing X-Road in the Timor-Leste government. MTC implements it, and TIC Timor (part of MTC) hosts it. The pilot between MTC (DNTT) and MOJ (DNRN) runs in year 1, and about 30 more institutions join by year 5.

- **To present:** the **budget slides** at <http://localhost:8000/budget-deck.html>. Use full screen, or save them as PDF, one slide per page.
- **To change the figures:** the **budget calculator** in the portal (<http://localhost:8000/#production>). The slides, the calculator and this page use the same model ([`portal/html/assets/budget.js`](../portal/html/assets/budget.js)).

> **Indicative, not a quote.** Most unit prices are estimates. Replace them with quotes and the civil service pay scale (section 5) before using the budget in a budget request or procurement.

## 1. Summary

| | |
| --- | --- |
| **Year 1**: central setup, national PKI, pilot | **$1.12 million** |
| **Each year from year 2**: about 8 institutions joining | **$0.70 to $0.78 million** |
| **5-year total**: 32 institutions, 64 services | **$4.05 million** |
| **To connect one institution** (once) | **$35,000** |

- **X-Road software is free** (open source). The money buys security equipment, the national PKI, people, and the changes each institution makes to its systems.
- **The operator and the PKI are a fixed cost.** They cost about the same for 2 institutions as for 32.
- **From year 2, the budget follows the rollout.** Each institution adds $35,000 once: $5,000 for onboarding and 2 services at $15,000 each.

## 2. Who Does What

| | Owner | Cost in the budget |
| --- | --- | --- |
| Data center: VMs, storage, backups, network zones, OS patching, power | **TIC Timor** | No hosting charge: TIC Timor is part of MTC. $5,000 to set up the network zones |
| X-Road operator: Central Server, member registration, support | **MTC X-Road team** | Setup, staff, technical assistance |
| National PKI: root CA, issuing CA, OCSP, timestamping, HSMs | **MTC** | HSMs, CA software, setup, audit, PKI specialists |
| Security Server and services of each member | **Each institution** | Onboarding, changes to its systems, a part-time administrator |

Using TIC Timor instead of a new cluster saves about $470,000 over 5 years. There are no new hosts or firewalls to buy, and the team needs one system administrator instead of two.

## 3. Five-Year Plan

| USD | Year 1 | Year 2 | Year 3 | Year 4 | Year 5 | 5 years |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Institutions joining (in total) | 2 (2) | 6 (8) | 8 (16) | 8 (24) | 8 (32) | 32 |
| Central setup (once) | $392k | – | – | – | – | $392k |
| Connecting institutions | $70k | $210k | $280k | $280k | $280k | $1,120k |
| Running costs: support, CA software, audit | $150k | $170k | $175k | $180k | $185k | $860k |
| Staff and technical assistance | $290k | $217k | $148k | $170k | $194k | $1,019k |
| Import markup and 15 % contingency | $214k | $106k | $108k | $112k | $117k | $658k |
| **Total** | **$1,117k** | **$703k** | **$710k** | **$743k** | **$777k** | **$4,049k** |

What each line contains:

- **Central setup:**
  - 4 network HSMs ($140k)
  - root CA HSMs and computers ($30k)
  - PKI setup and secure room ($80k)
  - X-Road setup and security tests ($95k)
  - regulations and agreements ($30k)
  - network zones, time servers and storage ($17k)
- **Connecting institutions:** $35,000 per institution.
- **Running costs:** HSM support, CA software ($62k a year), the PKI audit ($40k a year), the yearly security retest, and training.
- **Staff:**
  - civil servants: an operator lead, a service desk, and a quarter of a Security Server administrator per institution
  - contracted specialists: an X-Road system administrator and 2 PKI specialists
- **Technical assistance:** international X-Road and PKI experts for 12 months in year 1 and 6 months in year 2.
- **Import markup:** about 30 % on imported equipment (supplier margin, freight, import duty and sales tax), plus the supplier margin on subscriptions.
- **Running costs rise 3 % a year.**

## 4. Ways to Lower the Cost

| Option | Saves over 5 years | Trade-off |
| --- | ---: | --- |
| Open source CA software instead of commercial | about $435,000 | Needs stronger PKI skills in-house, no vendor support |
| Development partners fund the technical assistance | about $310,000 | Moves the cost off the government budget |
| Customs exemption for government imports | about $19,000 | None |

## 5. Before Using the Budget

- [ ] Confirm which institutions join each year, and their services.
- [ ] Agree with **TIC Timor** on capacity for about 70 VMs, backup power, and a second room for recovery.
- [ ] Confirm the **legal basis** for the national PKI, and who accredits and audits the CA.
- [ ] Get **quotes** for HSMs, CA software, the PKI setup and audit, and the security tests, delivered in Dili.
- [ ] Replace the salaries with the **civil service pay scale** and the market rate for specialists.
- [ ] Ask **Customs** whether government imports are exempt from duty and sales tax.
- [ ] Discuss funding of technical assistance and equipment with **development partners**.

## Annex: Main Unit Prices

| Item | USD | Source |
| --- | --- | --- |
| Network HSM | 35,000 + 20 % support a year | Reseller listings of $16,000 to $58,000 ([Insight](https://www.insight.com/en_US/shop/product/908-000367-005-000/(dnu)%20thales%20esecurity%20inc/908-000367-005-000/Luna-Network-Hsm-A750-Pwd-Enterprise-Perf-16Mb-5-Partitions-Fm-Ready-Grk16-Sw720-Fw-703720/), [CDW](https://www.cdw.ca/product/thales-luna-network-hsm-s750-bun/5151305)) |
| Root CA HSM; root CA computer | 12,000; 3,000 | Estimate |
| CA software, commercial, per year | 62,000 | EJBCA listing ([Microsoft Security Store](https://securitystore.microsoft.com/solutions/primekey.ejbca_saas_akv)); the open source edition is free |
| PKI setup, CP/CPS, key ceremony; PKI audit per year | 60,000; 40,000 | Estimate |
| X-Road central setup; penetration and load test | 60,000; 35,000 (then 15,000 a year) | Estimate |
| Onboarding per institution; change per service | 5,000; 15,000 | Estimate; a service can cost $10,000 to $40,000 |
| Staff per month: lead, service desk, administrator at an institution | 1,200; 500; 600 (+15 % overhead) | Estimate; confirm with the civil service pay scale |
| Staff per month: contracted X-Road administrator, PKI specialist | 2,000 each | Estimate; local market rate |
| International technical assistance, per person-month | 15,000 | Estimate |
| Import duty; sales tax on imports | 5 %; 2.5 % | [Timor-Leste Trade Information Portal](https://www.timor-lestetradeportal.com/en-gb/site/display/1229) |
| Supplier margin; freight to Dili | 15 %; 5 % | Estimate |
| Price increase a year; contingency | 3 %; 15 % | Estimate; common practice |

All prices can be edited in the budget calculator, which also exports the plan as CSV. The hardware behind these figures is in [Production Requirements](production-requirements.md).
