import type { Plan, Settings } from "./data";
import { NOT_SERVED } from "./countries";
import { usd } from "./format";
import { FIRM } from "@/components/ui";

/** From the client, 1 January 2027. Check them against the trade licence before launch. */
export const EMAIL = "tradesupport@oriix.net";
export const COMPANY = "Trade Oriix Ltd";
const ADDRESS = "registered in DMCC, Dubai, United Arab Emirates", LAW = "the United Arab Emirates";
/** Turn off once a lawyer has approved the text. */
export const DRAFT = true;

type Part = [title: string, paragraphs: string[]];
export type Legal = { title: string; intro: string; parts: Part[] };
export const LEGAL_PAGES = [["terms", "Terms"], ["privacy", "Privacy"], ["refunds", "Refunds"], ["risk", "Risk warning"]] as const;

/** The numbers come from the live settings, so these pages never disagree with the rules page. */
export function legal(page: string, s: Settings, plans: Plan[]): Legal | null {
  const places = new Intl.ListFormat("en-GB").format(NOT_SERVED), later = plans.some((p) => p.pay_later);
  const pages: Record<string, Legal> = {
    terms: {
      title: "Terms of service",
      intro: `These terms are an agreement between you and ${COMPANY}, ${ADDRESS}, which runs ${FIRM}. By opening an account or buying a challenge, you accept them.`,
      parts: [
        ["What we sell", [`${FIRM} sells access to trading challenges on simulated accounts. Prices follow the real market, but the money in every account is virtual. This is also true for funded accounts. We do not place your trades in a real market, hold your money for trading, or manage investments.`, "The price you pay is a fee for using the service. It is not a deposit or an investment."]],
        ["Who can join", ["You must be 18 or older, and you must use your own real name.", `We cannot accept people who live in ${places}, or in Crimea, Donetsk or Luhansk.`, "You may have only one login. Do not share it. You are responsible for what happens under it."]],
        ["Passing and failing", [`An account ends if its value falls by more than ${s.daily}% of the account size in one day, or reaches the overall limit of ${s.overall}%. Open trades count. The full and current rules are on the Rules page, and they are part of these terms.`, "An account keeps the rules that applied when you bought it, even if we change the rules later. Discounts and payments for inviting traders can change at any time for future purchases."]],
        ["What is not allowed", [`You may not use trading robots, copy another person’s trades, let another person trade for you, use mistakes in our prices or system, or use false documents. You can copy trades between your own accounts. On a funded account, you may not open or close trades within ${s.news_minutes} minutes of big news.`, "If you break these rules, we can refuse a payout or end the account. We will tell you the reason."]],
        ["Funded accounts and payouts", [`The first ${s.buffer}% of profit stays in the account. You receive ${s.share}% of the profit above it. Your first request can be made ${s.first_payout_days} days after funding, once you have traded on ${s.first_payout_traded} days, and then every ${s.payout_days} days. The smallest payout is ${usd(s.min_payout)}.`, "We check your identity before we pay. Payouts are sent in USDT to the wallet address you give us. Check it carefully: a payment to a wrong address cannot be taken back.", "You are responsible for any tax on the money you receive."]],
        ...(later ? [["Pay After Pass", ["With Pay After Pass, you pay a small entry fee first. The activation fee is due only after you pass. Your funded account opens after we receive it. If you do not pass, you owe nothing more."]] as Part] : []),
        ["Inviting traders", [`You earn ${s.invite_percent}% of what people you invited pay for their challenges. Partners in the sponsorship program can have a different share and other benefits, which their partner page shows. You may not invite yourself, send unwanted messages, or make promises about profit in our name.`]],
        ["Our service", ["We work to keep the platform running, but we cannot promise that it will never stop, be slow, or show a wrong price. If a fault on our side clearly changed the result of your account, write to us and we will review it and correct it where we can.", "Nothing in these terms limits rights that the law gives you and that cannot be given up."]],
        ["Changes and ending", ["We may change these terms. We will show the new date on this page, and tell you about important changes before they apply. You can stop using the service at any time.", `These terms follow the law of ${LAW}.`]],
        ["Contact", [`Write to ${EMAIL} or use the Contact page.`]],
      ],
    },
    privacy: {
      title: "Privacy policy",
      intro: `This page explains what ${COMPANY}, which runs ${FIRM}, knows about you, why, and what you can do about it.`,
      parts: [
        ["What we collect", ["When you join: your name, email address, country, and a protected form of your password that we cannot read.", "When you buy or ask for a payout: the accounts you buy, the ID of your crypto payment, and your wallet address. Crypto payments are public on their network.", "When you trade: every order, trade and result.", "Before a payout or funded account: pictures of your identity document and a photo of you holding it.", "When you write to us: your message and email address."]],
        ["Why we use it", ["To give you the service you bought, to check that the rules were followed, to pay you, to stop fraud and repeat accounts, to answer you, and to meet legal duties. We do not sell your data."]],
        ["Who can see it", ["Our team sees what it needs for its work. Your identity documents are in private storage that only our team can open.", "If you joined through someone’s link or code, that person sees your first name, one letter of your last name, your country, the day you joined, and how many challenges you bought.", "Supabase stores our database and files, and Netlify runs our website. They handle data for us. We may also have to give data to an authority when the law requires it.", "If you reach the leaderboard, other signed-in traders see your first name, the first letter of your last name, your country and your result."]],
        ["Cookies", ["We use cookies that keep you signed in. If you open a friend’s invite link, one more cookie remembers that link for 30 days. We do not use advertising or tracking cookies."]],
        ["How long we keep it", ["[How long to keep account records and identity documents, to be decided with a lawyer.]"]],
        ["Your rights", ["Depending on where you live, you can ask to see your data, correct it, receive a copy, or have it deleted. Some records must be kept because of the law. You can also complain to the data protection authority in your country.", `Write to ${EMAIL} or use the Contact page.`]],
      ],
    },
    refunds: {
      title: "Refund policy",
      intro: "Please read this before you pay for a challenge.",
      parts: [
        ["No refunds after paying", ["The price of a challenge is not returned once you have paid, whether or not you have started to trade. This includes the entry fee and the activation fee of Pay After Pass."]],
        ["If something goes wrong", ["If you paid twice, or paid and did not receive your account, write to us with the payment ID. We will open the account or return the money."]],
        ["When an account fails", [`Breaking a rule or a loss limit ends the account, and the price is not returned. You can try the same challenge again for ${s.retry_discount}% less.`]],
        ["How refunds are paid", ["Refunds are sent in USDT to a wallet address that you confirm. The network fee may be taken off."]],
        ["Your legal rights", ["Some countries give buyers extra rights, such as time to change their mind. This policy does not take those rights away."]],
      ],
    },
    risk: {
      title: "Risk warning",
      intro: "Trading is difficult, and most people who try it do not make money.",
      parts: [
        ["You may lose the price you paid", ["Many traders do not pass a challenge. If you do not pass, you lose the price of the challenge. Only pay what you can afford to lose, and never borrow money to buy one."]],
        ["Accounts are simulated", ["All accounts use virtual money, including funded accounts. Simulated results are not the same as results in a real market, where orders can be filled later, at another price, or not at all."]],
        ["Leverage makes changes bigger", [`With leverage of up to 1:${s.leverage}, a small move in price can end an account in seconds. Prices can also jump past your stop loss, for example after news or a weekend.`]],
        ["This is not advice", ["Nothing on this website is investment, legal or tax advice. Results of other traders, on the leaderboard or anywhere else, do not show what you will earn."]],
        ["Crypto payments", ["Payments and payouts use USDT. A payment sent to a wrong address or network is usually lost, and the value of USDT can change."]],
      ],
    },
  };
  return Object.hasOwn(pages, page) ? pages[page] : null;
}
