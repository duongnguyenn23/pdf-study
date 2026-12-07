import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

/**
 * Generates a clean 2-page English study & reading sample PDF
 * so the user can test word lookup, IPA phonetics, paragraph copy,
 * reading themes, and Apple Pencil drawing immediately.
 */
export async function createSampleStudyPdf(): Promise<ArrayBuffer> {
  const pdfDoc = await PDFDocument.create();
  const helvetica = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const helveticaBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const helveticaOblique = await pdfDoc.embedFont(StandardFonts.HelveticaOblique);

  const pageWidth = 595;
  const pageHeight = 842;

  // ---------- PAGE 1: Business English & Email Practice (inspired by user screenshot) ----------
  const p1 = pdfDoc.addPage([pageWidth, pageHeight]);

  // Header accent
  p1.drawRectangle({ x: 0, y: pageHeight - 36, width: pageWidth, height: 36, color: rgb(0.95, 0.97, 1) });
  p1.drawText('ENGLISH READING & WRITING PRACTICE - SAMPLE WORKBOOK', {
    x: 48,
    y: pageHeight - 23,
    size: 9,
    font: helveticaBold,
    color: rgb(0.15, 0.35, 0.72),
  });
  p1.drawRectangle({ x: pageWidth - 72, y: pageHeight - 36, width: 48, height: 36, color: rgb(0.96, 0.45, 0.14) });
  p1.drawText('01', {
    x: pageWidth - 55,
    y: pageHeight - 23,
    size: 11,
    font: helveticaBold,
    color: rgb(1, 1, 1),
  });

  let y = pageHeight - 80;

  p1.drawText('Unit 3.3: Mentioning Problems & Formal Complaints', {
    x: 48,
    y,
    size: 18,
    font: helveticaBold,
    color: rgb(0.08, 0.12, 0.2),
  });
  y -= 28;

  const introLines = [
    'When a prompt asks you to explain an issue or express dissatisfaction regarding',
    'a product or service, you can use clear, professional expressions such as:',
  ];
  for (const line of introLines) {
    p1.drawText(line, { x: 48, y, size: 11.5, font: helvetica, color: rgb(0.22, 0.25, 0.32) });
    y -= 17;
  }
  y -= 10;

  const bullets = [
    '- I am writing to complain about the delayed shipment of our office equipment.',
    '- I would like to raise an issue regarding the incomplete invoice we received.',
    '- I am writing in connection with a technical problem in our recent order.',
    '- I am writing to inform you of a discrepancy in the billing statement.',
  ];
  for (const b of bullets) {
    p1.drawText(b, { x: 64, y, size: 11, font: helvetica, color: rgb(0.15, 0.18, 0.24) });
    y -= 20;
  }

  y -= 16;
  p1.drawText('Example Email:', { x: 48, y, size: 13, font: helveticaBold, color: rgb(0.1, 0.14, 0.22) });
  y -= 14;

  // Email box
  const boxTop = y;
  const boxHeight = 250;
  p1.drawRectangle({
    x: 48,
    y: boxTop - boxHeight,
    width: pageWidth - 96,
    height: boxHeight,
    borderColor: rgb(0.75, 0.78, 0.84),
    borderWidth: 1,
    color: rgb(0.99, 0.99, 1),
  });

  let ey = boxTop - 22;
  const metaRows = [
    ['FROM:', 'Mark Hayes'],
    ['TO:', 'Easton Office Supply Company'],
    ['SUBJECT:', 'Incomplete Order #4821'],
    ['SENT:', 'November 30'],
  ];
  for (const [label, value] of metaRows) {
    p1.drawText(label, { x: 62, y: ey, size: 10.5, font: helveticaBold, color: rgb(0.3, 0.34, 0.4) });
    p1.drawText(value, { x: 135, y: ey, size: 10.5, font: helvetica, color: rgb(0.12, 0.14, 0.18) });
    ey -= 18;
  }

  ey -= 10;
  const emailBody = [
    'I placed a large order for office supplies from your company several weeks ago.',
    'I received the delivery yesterday; however, the shipment was not complete.',
    'It did not contain the two boxes of manila envelopes that I originally requested.',
    'Furthermore, one of the printer cartridges arrived damaged during transit.',
    'Could you please investigate this matter and resolve the problem promptly?',
    '',
    'Thank you for your immediate attention,',
    'Mark Hayes',
  ];
  for (const line of emailBody) {
    if (line) {
      p1.drawText(line, { x: 62, y: ey, size: 11, font: helvetica, color: rgb(0.15, 0.17, 0.22) });
    }
    ey -= 17;
  }

  y = boxTop - boxHeight - 32;
  p1.drawText('Directions: Respond to the email as if you were an employee of Easton Office Supply.', {
    x: 48,
    y,
    size: 11,
    font: helveticaOblique,
    color: rgb(0.1, 0.22, 0.45),
  });
  y -= 18;
  p1.drawText('In your response, apologize sincerely, explain TWO causes, and propose ONE solution.', {
    x: 48,
    y,
    size: 11,
    font: helveticaOblique,
    color: rgb(0.1, 0.22, 0.45),
  });

  y -= 36;
  p1.drawText('Tip: Tap any English word to see its Vietnamese meaning and IPA pronunciation.', {
    x: 48,
    y,
    size: 10,
    font: helvetica,
    color: rgb(0.42, 0.46, 0.54),
  });
  y -= 16;
  p1.drawText('Use the Apple Pencil toolbar at the bottom to write notes or highlight key phrases.', {
    x: 48,
    y,
    size: 10,
    font: helvetica,
    color: rgb(0.42, 0.46, 0.54),
  });

  // ---------- PAGE 2: Short Book Excerpt for Online Reading Practice ----------
  const p2 = pdfDoc.addPage([pageWidth, pageHeight]);
  p2.drawRectangle({ x: 0, y: pageHeight - 36, width: pageWidth, height: 36, color: rgb(0.95, 0.97, 1) });
  p2.drawText('READING EXCERPT - HABITS OF DEEP LEARNING', {
    x: 48,
    y: pageHeight - 23,
    size: 9,
    font: helveticaBold,
    color: rgb(0.15, 0.35, 0.72),
  });
  p2.drawRectangle({ x: pageWidth - 72, y: pageHeight - 36, width: 48, height: 36, color: rgb(0.96, 0.45, 0.14) });
  p2.drawText('02', {
    x: pageWidth - 55,
    y: pageHeight - 23,
    size: 11,
    font: helveticaBold,
    color: rgb(1, 1, 1),
  });

  let y2 = pageHeight - 85;
  p2.drawText('Chapter 1: The Architecture of Focus', {
    x: 48,
    y: y2,
    size: 20,
    font: helveticaBold,
    color: rgb(0.08, 0.12, 0.2),
  });
  y2 -= 36;

  const paragraphs = [
    [
      'Reading deeply in a digital age requires deliberate intention. When we engage with',
      'a challenging book, our minds build intricate mental models by connecting unfamiliar',
      'vocabulary with lived experience. Rather than skimming headlines, attentive readers',
      'pause to reflect, annotate margins, and question the author with curiosity.',
    ],
    [
      'Language acquisition thrives on context. Encountering an unfamiliar word inside a',
      'vivid sentence allows the brain to anchor both its pronunciation and subtle nuance.',
      'By immediately checking the phonetic transcription and listening to the natural',
      'rhythm of speech, learners transform passive recognition into active fluency.',
    ],
    [
      'Consistent daily reading, even for twenty quiet minutes before sleep, compounds',
      'remarkably over months. Switching to a warm sepia tone or dark reading theme reduces',
      'visual fatigue, turning a tablet into a calm sanctuary for lifelong discovery.',
    ],
  ];

  for (const para of paragraphs) {
    for (const line of para) {
      p2.drawText(line, { x: 48, y: y2, size: 12.5, font: helvetica, color: rgb(0.16, 0.18, 0.24) });
      y2 -= 20;
    }
    y2 -= 18;
  }

  const bytes = await pdfDoc.save();
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

/**
 * Generates a clean blank white A4 PDF for Apple Pencil handwriting notes.
 */
export async function createBlankWhitePdf(pageCount = 5): Promise<ArrayBuffer> {
  const pdfDoc = await PDFDocument.create();
  const pageWidth = 595;
  const pageHeight = 842;

  for (let i = 0; i < pageCount; i++) {
    const page = pdfDoc.addPage([pageWidth, pageHeight]);
    page.drawRectangle({
      x: 0,
      y: 0,
      width: pageWidth,
      height: pageHeight,
      color: rgb(1, 1, 1),
    });
  }

  const bytes = await pdfDoc.save();
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

