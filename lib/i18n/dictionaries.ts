export type Locale = 'ar' | 'en';

export interface Dictionary {
  dir: 'rtl' | 'ltr';
  langLabel: string;
  brand: {
    nameAr: string;
    nameEn: string;
    tagline: string;
    priorityTitle: string;
    prioritySub: string;
  };
  nav: {
    home: string;
    about: string;
    doctors: string;
    services: string;
    appointments: string;
    insurance: string;
    healthTips: string;
    contact: string;
    bookAppointment: string;
    staffPortal: string;
    patientPortal: string;
    faq: string;
  };
  hero: {
    bookNow: string;
    learnMore: string;
    features: Array<{ title: string; subtitle: string }>;
  };
  specialtiesSection: {
    kicker: string;
    heading: string;
    description: string;
    exploreServices: string;
    viewSpecialty: string;
  };
  bookingWidget: {
    title: string;
    selectSpecialty: string;
    selectDoctor: string;
    chooseDate: string;
    checkAvailability: string;
    availableSlots: string;
    noSlots: string;
    patientName: string;
    phone: string;
    emailOptional: string;
    reasonOptional: string;
    confirmBooking: string;
    bookingConfirmed: string;
    referenceLabel: string;
    loadingSlots: string;
    chooseTimeSlot: string;
  };
  hurghadaBanner: {
    title: string;
    subtitle: string;
    contactUs: string;
    whatsappTooltip: string;
  };
  internationalSection: {
    kicker: string;
    title: string;
    description: string;
    directBillingTitle: string;
    directBillingDesc: string;
    reimbursementTitle: string;
    reimbursementDesc: string;
    requiredDocsTitle: string;
    requiredDocs: string[];
    disclaimer: string;
    ctaEnquiry: string;
  };
  whyChoose: {
    kicker: string;
    title: string;
    cards: Array<{ title: string; desc: string }>;
  };
  footer: {
    rights: string;
    privacy: string;
    terms: string;
    patientInfo: string;
    staffAccess: string;
    quickLinks: string;
    contactInfo: string;
    pendingConfirmNote: string;
  };
  common: {
    loading: string;
    save: string;
    cancel: string;
    close: string;
    search: string;
    submit: string;
    status: string;
    actions: string;
    back: string;
    egp: string;
    verified: string;
    pendingConfirmation: string;
  };
}

export const DICTIONARIES: Record<Locale, Dictionary> = {
  ar: {
    dir: 'rtl',
    langLabel: 'العربية',
    brand: {
      nameAr: 'عيادات بروميد التخصصية',
      nameEn: 'Promed Clinics',
      tagline: 'عناية من القلب .. لصحة أفضل',
      priorityTitle: 'صحتك',
      prioritySub: 'أولويتنا',
    },
    nav: {
      home: 'الرئيسية',
      about: 'من نحن',
      doctors: 'أطباؤنا',
      services: 'خدماتنا',
      appointments: 'المواعيد',
      insurance: 'التأمين الدولي',
      healthTips: 'نصائح طبية',
      contact: 'تواصل معنا',
      bookAppointment: 'احجز موعدك',
      staffPortal: 'بوابة الإدارة الطبية',
      patientPortal: 'بوابة المريض',
      faq: 'الأسئلة الشائعة',
    },
    hero: {
      bookNow: 'احجز موعدك الآن',
      learnMore: 'معرفة المزيد',
      features: [
        { title: 'رعاية طبية عالية الجودة', subtitle: 'التزام بمعايير السلامة' },
        { title: 'فريق طبي متخصص', subtitle: 'تخصصات طبية متعددة' },
        { title: 'تنسيق ودعم مستمر', subtitle: 'للحالات الطارئة والمواعيد' },
        { title: 'خدمة ثنائية اللغة', subtitle: 'العربية والإنجليزية' },
        { title: 'دعم التأمين الدولي', subtitle: 'للمقيمين والزائرين' },
      ],
    },
    specialtiesSection: {
      kicker: 'تخصصاتنا الطبية',
      heading: 'رعاية طبية شاملة تحت سقف واحد',
      description: 'في عيادات بروميد، نقدم رعاية طبية متخصصة في الغردقة مع مرافق حديثة وفريق يهتم براحتك وسلامتك.',
      exploreServices: 'استكشف خدماتنا',
      viewSpecialty: 'تفاصيل العيادة',
    },
    bookingWidget: {
      title: 'احجز موعدك',
      selectSpecialty: 'اختر التخصص الطبي',
      selectDoctor: 'اختر الطبيب / العيادة',
      chooseDate: 'اختر التاريخ',
      checkAvailability: 'عرض المواعيد المتاحة',
      availableSlots: 'الأوقات المتاحة (بتوقيت مصر)',
      noSlots: 'لا توجد أوقات متاحة في هذا التاريخ، يرجى اختيار يوم آخر.',
      patientName: 'الاسم الكامل للمريض',
      phone: 'رقم الهاتف / واتساب',
      emailOptional: 'البريد الإلكتروني (اختياري)',
      reasonOptional: 'سبب الزيارة (اختياري)',
      confirmBooking: 'تأكيد الحجز',
      bookingConfirmed: 'تم تسجيل موعدك بنجاح',
      referenceLabel: 'رقم مرجع الحجز',
      loadingSlots: 'جاري التحقق من المواعيد...',
      chooseTimeSlot: 'اختر الوقت المناسب',
    },
    hurghadaBanner: {
      title: 'رعاية صحية موثوقة في الغردقة',
      subtitle: 'للمرضى المحليين والزائرين الدوليين على ساحل البحر الأحمر',
      contactUs: 'تواصل معنا',
      whatsappTooltip: 'تواصل عبر واتساب',
    },
    internationalSection: {
      kicker: 'المرضى الدوليون والتأمين',
      title: 'مكتب تنسيق المرضى الدوليين والتأمين الصحي',
      description:
        'نقدم للزائرين والمقيمين الأجانب في الغردقة تنسيقاً كاملاً باللغة الإنجليزية لحجز المواعيد وإعداد المستندات الطبية اللازمة للتأمين.',
      directBillingTitle: 'الفوترة المباشرة عبر الشبكات المعتمدة',
      directBillingDesc:
        'تُطبّق فقط عند وجود تعاقد ساري ومعتمد أو خطاب ضمان دفع (GOP) من شركة التأمين بعد التحقق المسبق من الأهلية.',
      reimbursementTitle: 'نظام الدفع والاسترداد المالي',
      reimbursementDesc:
        'تجهيز فاتورة مفصلة وتقرير طبي معتمد ونتائج التحاليل والروشتة لتقديمها لشركة التأمين الدولية الخاصة بك.',
      requiredDocsTitle: 'المستندات المطلوبة عند الزيارة',
      requiredDocs: [
        'جواز السفر أو بطاقة إثبات الهوية السارية.',
        'بطاقة التأمين الصحي أو وثيقة تأمين السفر.',
        'خطاب ضمان الدفع (GOP) أو رقم الموافقة المسبقة إن وجد.',
      ],
      disclaimer:
        'ملاحظة: لا تعلن العيادة عن اعتماد أي شركة تأمين للفوترة المباشرة إلا بعد توثيق التعاقد الرسمي. عرض البطاقة التأمينية لا يعني الموافقة التلقائية على التغطية.',
      ctaEnquiry: 'إرسال استفسار تأمين دولي',
    },
    whyChoose: {
      kicker: 'لماذا عيادات بروميد',
      title: 'تنظيم طبي متكامل يضع سلامة المريض أولاً',
      cards: [
        {
          title: 'تخصصات متكاملة',
          desc: 'ست عيادات وتخصصات رئيسية مترابطة مع معمل تحاليل لسرعة التقييم الطبي.',
        },
        {
          title: 'سجلات طبية منظمة',
          desc: 'توثيق إلكتروني دقيق للتشخيص والوصفات الطبية ونتائج المعمل مع الحفاظ على سرية البيانات.',
        },
        {
          title: 'خدمة الغردقة والبحر الأحمر',
          desc: 'موقع يسهل الوصول إليه في شارع النصر بالغردقة مع دعم كامل باللغتين العربية والإنجليزية.',
        },
      ],
    },
    footer: {
      rights: 'جميع الحقوق محفوظة — عيادات بروميد التخصصية، الغردقة.',
      privacy: 'سياسة الخصوصية',
      terms: 'الشروط والأحكام',
      patientInfo: 'معلومات المرضى',
      staffAccess: 'دخول الطاقم الطبي والإدارة',
      quickLinks: 'روابط سريعة',
      contactInfo: 'بيانات التواصل والموقع',
      pendingConfirmNote: 'بعض بيانات الاتصال وساعات العمل تخضع للمراجعة والتأكيد من إدارة العيادة عبر لوحة التحكم.',
    },
    common: {
      loading: 'جاري التحميل...',
      save: 'حفظ',
      cancel: 'إلغاء',
      close: 'إغلاق',
      search: 'بحث',
      submit: 'إرسال',
      status: 'الحالة',
      actions: 'إجراءات',
      back: 'رجوع',
      egp: 'ج.م',
      verified: 'موثق',
      pendingConfirmation: 'قيد تأكيد العيادة',
    },
  },
  en: {
    dir: 'ltr',
    langLabel: 'English',
    brand: {
      nameAr: 'عيادات بروميد التخصصية',
      nameEn: 'Promed Clinics',
      tagline: 'Care from the Heart .. For Better Health',
      priorityTitle: 'Your Health',
      prioritySub: 'Our Priority',
    },
    nav: {
      home: 'Home',
      about: 'About Us',
      doctors: 'Our Doctors',
      services: 'Our Services',
      appointments: 'Appointments',
      insurance: 'Insurance',
      healthTips: 'Health Tips',
      contact: 'Contact',
      bookAppointment: 'Book Appointment',
      staffPortal: 'Staff Portal',
      patientPortal: 'Patient Portal',
      faq: 'FAQ',
    },
    hero: {
      bookNow: 'Book Appointment',
      learnMore: 'Learn More',
      features: [
        { title: 'High Quality Care', subtitle: 'Patient-first clinical standards' },
        { title: 'Expert Medical Team', subtitle: 'Multi-specialty outpatient care' },
        { title: 'Coordinated Support', subtitle: 'Appointments & follow-up' },
        { title: 'Multilingual Service', subtitle: 'Arabic & English' },
        { title: 'International Insurance', subtitle: 'Support & documentation' },
      ],
    },
    specialtiesSection: {
      kicker: 'Our Specialties',
      heading: 'Comprehensive Medical Care Under One Roof',
      description: 'At Promed Clinics, we provide professional medical care in Hurghada with modern facilities and a caring team.',
      exploreServices: 'Explore Our Services',
      viewSpecialty: 'View Specialty',
    },
    bookingWidget: {
      title: 'Book Your Appointment',
      selectSpecialty: 'Select Specialty',
      selectDoctor: 'Select Doctor / Duty Clinic',
      chooseDate: 'Choose Date',
      checkAvailability: 'Check Availability',
      availableSlots: 'Available Time Slots (Cairo Time)',
      noSlots: 'No open slots on this date. Please select another day.',
      patientName: 'Patient Full Name',
      phone: 'Phone / WhatsApp Number',
      emailOptional: 'Email Address (Optional)',
      reasonOptional: 'Reason for Visit (Optional)',
      confirmBooking: 'Confirm Appointment',
      bookingConfirmed: 'Appointment Confirmed',
      referenceLabel: 'Booking Reference',
      loadingSlots: 'Checking live schedule...',
      chooseTimeSlot: 'Choose a Time Slot',
    },
    hurghadaBanner: {
      title: 'Trusted Healthcare in Hurghada',
      subtitle: 'For Local and International Patients across the Red Sea',
      contactUs: 'Contact Us',
      whatsappTooltip: 'Message on WhatsApp',
    },
    internationalSection: {
      kicker: 'International Patients & Insurance',
      title: 'Dedicated International Patient Desk & Insurance Assistance',
      description:
        'English-speaking coordination in Hurghada for international travelers, expatriates, and dive/resort guests needing outpatient medical care and structured insurance documentation.',
      directBillingTitle: 'Direct Billing (Approved Networks)',
      directBillingDesc:
        'Available strictly when a verified network contract or active Guarantee of Payment (GOP) and eligibility confirmation are in place.',
      reimbursementTitle: 'Pay-and-Reimbursement Support',
      reimbursementDesc:
        'We prepare itemized invoices, clinician consultation summaries, prescriptions, and laboratory reports formatted for insurer reimbursement.',
      requiredDocsTitle: 'Required Documentation',
      requiredDocs: [
        'Valid passport or government-issued photo ID.',
        'Active health or travel insurance policy certificate/card.',
        'Pre-authorisation or Guarantee of Payment (GOP) reference if issued.',
      ],
      disclaimer:
        'Important: Promed Clinics does not claim network affiliation with any insurer unless a signed agreement is verified. Presenting an insurance card alone does not constitute coverage approval.',
      ctaEnquiry: 'Submit International Enquiry',
    },
    whyChoose: {
      kicker: 'Why Promed Clinics',
      title: 'Structured Outpatient Care Built Around Patient Safety',
      cards: [
        {
          title: 'Integrated Outpatient Clinics',
          desc: 'Six core outpatient clinics and on-site laboratory coordination under one roof in Hurghada.',
        },
        {
          title: 'Protected Medical Records',
          desc: 'Structured digital consultations, prescriptions, and lab histories protected by role-based access.',
        },
        {
          title: 'Bilingual Local & Visitor Access',
          desc: 'Seamless Arabic RTL and English LTR care coordination at El-Nasr Street, Hurghada.',
        },
      ],
    },
    footer: {
      rights: 'All rights reserved — Promed Clinics, Hurghada, Red Sea, Egypt.',
      privacy: 'Privacy Policy',
      terms: 'Terms & Conditions',
      patientInfo: 'Patient Information',
      staffAccess: 'Clinic Staff & Admin Portal',
      quickLinks: 'Quick Links',
      contactInfo: 'Contact & Location',
      pendingConfirmNote: 'Certain clinic phone numbers and operating hours are pending final administrative confirmation.',
    },
    common: {
      loading: 'Loading...',
      save: 'Save',
      cancel: 'Cancel',
      close: 'Close',
      search: 'Search',
      submit: 'Submit',
      status: 'Status',
      actions: 'Actions',
      back: 'Back',
      egp: 'EGP',
      verified: 'Verified',
      pendingConfirmation: 'Pending Clinic Confirmation',
    },
  },
};
