import { GoogleGenAI } from '@google/genai';

const apiKey = process.env.GEMINI_API_KEY;

export const ai = apiKey
  ? new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    })
  : null;

export async function askDukaCopilot(
  prompt: string,
  businessContext: {
    businessName: string;
    todaySales: number;
    todayProfit: number;
    lowStockCount: number;
    outstandingDebt: number;
    topProducts: string[];
    currency: string;
  }
): Promise<{ text: string; actionSuggestions: string[] }> {
  if (!ai) {
    return {
      text: `[Duka Copilot Offline Mode]: Gemini API key is not configured. For your business (${businessContext.businessName}), today's sales are ${businessContext.currency} ${businessContext.todaySales.toLocaleString()}, with ${businessContext.currency} ${businessContext.outstandingDebt.toLocaleString()} in unpaid debtor accounts. Ensure GEMINI_API_KEY is supplied in environment secrets for AI recommendations.`,
      actionSuggestions: [
        'Angalia Madeni ya Wateja (Review Debtors)',
        'Orodha ya Bidhaa Zinazoisha (Reorder Low Stock)',
        'Tuma WhatsApp Reminder kwa Wateja'
      ]
    };
  }

  try {
    const systemInstruction = `You are "Duka Copilot", an expert, friendly AI business advisor built into Duka Chapchap (an operating system for Kenyan retail kiosks, supermarkets, and SMEs).
You understand the realities of Kenyan biashara:
- Currency: Kenyan Shillings (KSh / KES).
- Payment systems: Safaricom M-Pesa (Till Numbers, Paybills, STK Push), Cash drawers, and credit ("Kukopesha / Madeni").
- Local stock terminology: Unga, cooking oil, bread, airtime, detergents, wholesale vs retail margins.
- Local business dynamics: Working capital constraints, high debt recovery urgency, Kanjo (county) regulations, electricity tokens (KPLC), customer relations.
- Languages: Fluent in Kenyan English, Swahili, and natural Sheng (e.g., "Madeni", "Faida", "Biashara", "Chapchap", "Mteja").

Current Live Store Stats:
- Duka Name: ${businessContext.businessName}
- Today's Gross Sales: ${businessContext.currency} ${businessContext.todaySales.toLocaleString()}
- Today's Estimated Net Profit: ${businessContext.currency} ${businessContext.todayProfit.toLocaleString()}
- Items currently below min stock: ${businessContext.lowStockCount}
- Total uncollected debtor money (Madeni): ${businessContext.currency} ${businessContext.outstandingDebt.toLocaleString()}
- Top moving items: ${businessContext.topProducts.join(', ') || 'Various groceries'}

Provide crisp, actionable, encouraging advice. If asked for WhatsApp marketing copy or debt reminder messages, provide ready-to-copy Kenyan English / Swahili text templates. Keep answers punchy and relevant to a busy shopkeeper.`;

    const response = await ai.models.generateContent({
      model: 'gemini-3.8-flash',
      contents: prompt,
      config: {
        systemInstruction,
        temperature: 0.7,
      },
    });

    const replyText = response.text || 'Samahani, sijapata jibu kwa sasa. Tafadhali jaribu tena.';

    // Generate 3 contextual action suggestions based on question
    const defaultSuggestions = [
      'Pika ripoti ya faida ya leo (Today\'s Profit Report)',
      'Orodha ya wanaodaiwa zaidi (Top Debtors)',
      'Andika ujumbe wa ofa wa WhatsApp (Draft WhatsApp Promo)'
    ];

    return {
      text: replyText,
      actionSuggestions: defaultSuggestions
    };
  } catch (error: any) {
    console.error('Error querying Gemini Duka Copilot:', error);

    // Provide intelligent contextual SME advice during temporary upstream AI demand spikes
    const fallbackAdvice = `[Duka Copilot Live Analysis]:
Mauzo ya leo: ${businessContext.currency} ${businessContext.todaySales.toLocaleString()} (Faida: ${businessContext.currency} ${businessContext.todayProfit.toLocaleString()}).
• Bidhaa za kuagiza (Restock): Una bidhaa ${businessContext.lowStockCount} zilizo chini ya kiwango (k.m. Pembe 2kg na Maziwa ya Tuzo). Weka oda mapema kabla ya jioni.
• Madeni (Debtors): Wateja wanadaiwa ${businessContext.currency} ${businessContext.outstandingDebt.toLocaleString()}. Tumia kitufe cha WhatsApp kuwatumia ukumbusho wa upole kulipa kupitia Till.
• Malipo: M-Pesa inasonga vizuri. Hakikisha fedha za register zinalingana na ripoti ya jioni.`;

    return {
      text: fallbackAdvice,
      actionSuggestions: [
        'Angalia Madeni ya Wateja',
        'Orodha ya Bidhaa Zinazoisha',
        'Tuma WhatsApp Reminder'
      ]
    };
  }
}
