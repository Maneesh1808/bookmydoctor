(function () {
  "use strict";

  const data = window.BMD_DATA || { centers: [], services: [] };
  const auth = window.BMD_AUTH;
  const STORAGE_CART = "bmd_cart_v1";
  const STORAGE_BOOKINGS = "bmd_bookings_v1";

  const state = {
    category: "all",
    city: "All",
    search: "",
    symptom: "all",
    homeOnly: false,
    noFastingOnly: false,
    sort: "recommended",
    promoCode: "",
    user: auth ? auth.getUser() : null,
    backendActive: false,
    cart: loadJSON(STORAGE_CART, []),
    bookings: loadJSON(STORAGE_BOOKINGS, [])
  };

  const SYMPTOM_KEYWORDS = {
    fever: ["cbc", "fever", "dengue", "malaria", "typhoid", "general medicine", "internal medicine", "pediatrics"],
    stomach: ["abdomen", "kub", "lft", "liver", "kidney", "kft", "gastroenterology", "urology"],
    chest: ["chest x-ray", "hrct", "ecg", "echo", "tmt", "pft", "cardiology", "pulmonology", "heart"],
    ortho: ["spine", "knee", "mri", "orthopedics", "vitamin d"],
    metabolic: ["hba1c", "thyroid", "lipid", "endocrinology", "full body"]
  };

  // DOM References
  const els = {
    authGuestLinks: document.getElementById("authGuestLinks"),
    authUserControls: document.getElementById("authUserControls"),
    headerUserName: document.getElementById("headerUserName"),
    logoutBtn: document.getElementById("logoutBtn"),
    cityFilter: document.getElementById("cityFilter"),
    searchInput: document.getElementById("searchInput"),
    heroSearchForm: document.getElementById("heroSearchForm"),
    categoryTabs: document.getElementById("categoryTabs"),
    symptomBar: document.getElementById("symptomBar"),
    catalogGrid: document.getElementById("catalogGrid"),
    catalogTitle: document.getElementById("catalogTitle"),
    catalogCount: document.getElementById("catalogCount"),
    homeCollectionOnly: document.getElementById("homeCollectionOnly"),
    noFastingOnly: document.getElementById("noFastingOnly"),
    sortSelect: document.getElementById("sortSelect"),
    resetFiltersBtn: document.getElementById("resetFiltersBtn"),
    clearEmptyBtn: document.getElementById("clearEmptyBtn"),
    emptyState: document.getElementById("emptyState"),
    partnersGrid: document.getElementById("partnersGrid"),

    cartBadge: document.getElementById("cartBadge"),
    bookingsBadge: document.getElementById("bookingsBadge"),
    openCartBtn: document.getElementById("openCartBtn"),
    openBookingsBtn: document.getElementById("openBookingsBtn"),
    cartOverlay: document.getElementById("cartOverlay"),
    cartDrawer: document.getElementById("cartDrawer"),
    cartEmptyMsg: document.getElementById("cartEmptyMsg"),
    cartContent: document.getElementById("cartContent"),
    cartItemsList: document.getElementById("cartItemsList"),

    promoInput: document.getElementById("promoInput"),
    applyPromoBtn: document.getElementById("applyPromoBtn"),
    promoFeedback: document.getElementById("promoFeedback"),

    bookingForm: document.getElementById("bookingForm"),
    visitMode: document.getElementById("visitMode"),
    visitModeNote: document.getElementById("visitModeNote"),
    selectedCenter: document.getElementById("selectedCenter"),
    bookingDate: document.getElementById("bookingDate"),
    bookingSlot: document.getElementById("bookingSlot"),
    patientName: document.getElementById("patientName"),
    patientAge: document.getElementById("patientAge"),
    patientGender: document.getElementById("patientGender"),
    patientPhone: document.getElementById("patientPhone"),
    patientEmail: document.getElementById("patientEmail"),
    homeAddressGroup: document.getElementById("homeAddressGroup"),
    patientAddress: document.getElementById("patientAddress"),
    referralNotes: document.getElementById("referralNotes"),
    paymentMethod: document.getElementById("paymentMethod"),
    priceSummary: document.getElementById("priceSummary"),
    formError: document.getElementById("formError"),

    modalOverlay: document.getElementById("modalOverlay"),
    modalTitle: document.getElementById("modalTitle"),
    modalBody: document.getElementById("modalBody"),
    closeModalBtn: document.getElementById("closeModalBtn"),
    toastContainer: document.getElementById("toastContainer")
  };

  function loadJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function saveJSON(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Ignore storage quota issues gracefully
    }
  }

  function escapeHTML(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatINR(amount) {
    return "₹" + Number(amount || 0).toLocaleString("en-IN");
  }

  function showToast(message) {
    const toast = document.createElement("div");
    toast.className = "toast";
    toast.textContent = message;
    els.toastContainer.appendChild(toast);
    setTimeout(() => {
      toast.remove();
    }, 2800);
  }

  function getCategoryTitle(cat) {
    const map = {
      all: "All Uttar Pradesh Hospitals, Doctors, Labs & Tests",
      blood: "Blood Tests & Pathology Panels (Uttar Pradesh)",
      usg: "Ultrasound (USG) & Doppler Scans",
      xray: "Digital X-Ray Examinations",
      scan: "CT & MRI Advanced Imaging",
      cardiac: "Heart (ECG, Echo, TMT) & Specialized Tests",
      package: "Comprehensive Health Checkup Packages",
      hospital: "Uttar Pradesh Multi-Specialty Hospitals",
      doctor: "Uttar Pradesh Specialist Doctors (Qualification & Sitting Hospital)"
    };
    return map[cat] || map.all;
  }

  function getDoctorDirectoryItems() {
    const docs = [];
    data.services.forEach((svc) => {
      if (svc.category !== "hospital") return;
      (svc.doctors || []).forEach((doc) => {
        docs.push({
          id: doc.id,
          hospitalId: svc.id,
          category: "doctor",
          categoryLabel: `${doc.dept} Doctor`,
          title: doc.name,
          shortDesc: doc.qual,
          hospitalTitle: svc.title,
          hospitalAddress: svc.address,
          sittingRoom: doc.sittingRoom || "Main OPD Wing",
          sittingTimings: doc.sittingTimings || "Mon–Sat • 10:00 AM – 2:00 PM",
          dept: doc.dept,
          price: doc.fee,
          mrp: doc.fee,
          rating: svc.rating,
          cities: svc.cities,
          homeCollection: false,
          fastingRequired: false,
          accreditation: svc.accreditation,
          preparation: svc.preparation,
          reportTime: "Confirmed OPD Slot",
          docObj: doc,
          hospObj: svc
        });
      });
    });
    return docs;
  }

  function getFilteredServices() {
    const query = state.search.trim().toLowerCase();
    const basePool =
      state.category === "doctor"
        ? getDoctorDirectoryItems()
        : state.category === "all"
          ? [...data.services, ...getDoctorDirectoryItems()]
          : data.services;

    let list = basePool.filter((item) => {
      if (state.category !== "all" && item.category !== state.category) return false;
      if (state.city !== "All" && !item.cities.includes(state.city)) return false;
      if (state.homeOnly && !item.homeCollection) return false;
      if (state.noFastingOnly && item.fastingRequired) return false;

      if (state.symptom !== "all") {
        const keywords = SYMPTOM_KEYWORDS[state.symptom] || [];
        const hay = [
          item.title,
          item.shortDesc,
          item.categoryLabel,
          item.whyDone,
          item.dept,
          (item.specialties || []).join(" "),
          (item.doctors || []).map((d) => d.dept).join(" ")
        ]
          .join(" ")
          .toLowerCase();
        if (!keywords.some((kw) => hay.includes(kw))) return false;
      }

      if (query) {
        const doctorText = (item.doctors || [])
          .map((d) => `${d.name} ${d.dept} ${d.qual} ${d.sittingRoom || ""}`)
          .join(" ");
        const specText = (item.specialties || []).join(" ");
        const haystack = [
          item.title,
          item.shortDesc,
          item.categoryLabel,
          item.whyDone,
          item.sampleOrModality,
          item.hospitalTitle,
          item.hospitalAddress,
          item.sittingRoom,
          item.sittingTimings,
          item.dept,
          doctorText,
          specText,
          item.cities.join(" ")
        ]
          .join(" ")
          .toLowerCase();

        if (!haystack.includes(query)) return false;
      }

      return true;
    });

    if (state.sort === "price-asc") {
      list = [...list].sort((a, b) => a.price - b.price);
    } else if (state.sort === "price-desc") {
      list = [...list].sort((a, b) => b.price - a.price);
    } else if (state.sort === "rating-desc") {
      list = [...list].sort((a, b) => b.rating - a.rating);
    }

    return list;
  }

  function renderCatalog() {
    const items = getFilteredServices();
    els.catalogTitle.textContent = getCategoryTitle(state.category);
    els.catalogCount.textContent = `Showing ${items.length} ${items.length === 1 ? "service" : "services"}${state.city !== "All" ? ` in ${state.city}` : ""}`;

    if (items.length === 0) {
      els.catalogGrid.innerHTML = "";
      els.emptyState.classList.remove("hidden");
      return;
    }

    els.emptyState.classList.add("hidden");

    els.catalogGrid.innerHTML = items
      .map((item) => {
        const discountPct = item.mrp > item.price ? Math.round(((item.mrp - item.price) / item.mrp) * 100) : 0;
        const isHospital = item.category === "hospital";
        const isDoctor = item.category === "doctor";
        const inCart = isDoctor
          ? state.cart.some((c) => c.cartKey === `${item.hospitalId}::${item.id}`)
          : state.cart.some((c) => c.serviceId === item.id);

        return `
          <article class="service-card" data-id="${escapeHTML(item.id)}">
            <div>
              <div class="card-top">
                <span class="pill pill-${escapeHTML(item.category)}">${escapeHTML(item.categoryLabel)}</span>
                <span class="rating-pill">&#9733; ${item.rating.toFixed(1)}</span>
              </div>
              <h3 class="card-title">${escapeHTML(item.title)}</h3>
              <p class="card-desc">${escapeHTML(item.shortDesc)}</p>
              ${
                isDoctor
                  ? `<div class="doctor-sitting-box" style="margin-top:0.55rem;">
                      <div><strong>Sits at:</strong> ${escapeHTML(item.hospitalTitle)}</div>
                      <div><strong>Chamber:</strong> ${escapeHTML(item.sittingRoom)}</div>
                      <div><strong>Timings:</strong> ${escapeHTML(item.sittingTimings)}</div>
                    </div>`
                  : ""
              }
            </div>

            <div class="card-meta">
              <span class="meta-tag">${escapeHTML(item.accreditation)}</span>
              <span class="meta-tag">${isHospital || isDoctor ? "OPD Consultation" : `Report: ${escapeHTML(item.reportTime)}`}</span>
              <span class="meta-tag ${item.homeCollection ? "home-yes" : "center-only"}">
                ${item.homeCollection ? "Home Collection Available" : isDoctor ? `${escapeHTML(item.cities[0])} OPD Visit` : "Center / Hospital Visit"}
              </span>
              ${
                item.fastingRequired
                  ? '<span class="meta-tag prep-fasting">Fasting Required</span>'
                  : ""
              }
            </div>

            <div class="card-footer">
              <div class="price-block">
                <span class="price-now">${formatINR(item.price)}</span>
                ${item.mrp > item.price ? `<span class="price-mrp">${formatINR(item.mrp)}</span>` : ""}
                ${discountPct > 0 ? `<span class="price-off">${discountPct}% off</span>` : ""}
              </div>
              <div class="card-actions">
                <button type="button" class="btn btn-outline btn-sm" data-action="details" data-id="${escapeHTML(item.id)}">
                  ${isHospital ? "View Doctors" : isDoctor ? "Hospital Info" : "What Happens"}
                </button>
                <button type="button" class="btn ${inCart ? "btn-ghost" : "btn-primary"} btn-sm" data-action="book" data-id="${escapeHTML(item.id)}">
                  ${isHospital ? "Select Doctor" : isDoctor ? (inCart ? "Booked ✓" : "Book Consult") : inCart ? "Added ✓" : "+ Add"}
                </button>
              </div>
            </div>
          </article>
        `;
      })
      .join("");
  }

  function renderPartners() {
    const filteredCenters =
      state.city === "All" ? data.centers : data.centers.filter((c) => c.city === state.city);

    els.partnersGrid.innerHTML = filteredCenters
      .map(
        (c) => `
      <article class="partner-card">
        <span class="partner-type">${escapeHTML(c.accreditation)}</span>
        <h3>${escapeHTML(c.name)}</h3>
        <p>${escapeHTML(c.type)} &bull; ${escapeHTML(c.area)}, ${escapeHTML(c.city)}</p>
        <p class="muted">${escapeHTML(c.timings)} &bull; &#9733; ${c.rating}</p>
      </article>
    `
      )
      .join("");
  }

  function updateBadges() {
    els.cartBadge.textContent = String(state.cart.length);
    const activeBookings = state.bookings.filter((b) => b.status === "Confirmed").length;
    els.bookingsBadge.textContent = String(activeBookings);
  }

  function addItemToCart(cartEntry) {
    const exists = state.cart.some(
      (item) => item.cartKey === cartEntry.cartKey
    );
    if (exists) {
      showToast(`${cartEntry.title} is already in your booking bag.`);
      return;
    }
    state.cart.push(cartEntry);
    saveJSON(STORAGE_CART, state.cart);
    updateBadges();
    renderCatalog();
    renderCartDrawer();
    showToast(`Added: ${cartEntry.title}`);
  }

  function addServiceById(serviceId) {
    const svc = data.services.find((s) => s.id === serviceId);
    if (!svc) return;

    if (svc.category === "hospital") {
      openHospitalModal(svc);
      return;
    }

    addItemToCart({
      cartKey: svc.id,
      serviceId: svc.id,
      title: svc.title,
      categoryLabel: svc.categoryLabel,
      price: svc.price,
      homeCollection: svc.homeCollection,
      fastingRequired: svc.fastingRequired,
      preparation: svc.preparation,
      reportTime: svc.reportTime,
      cities: svc.cities
    });
  }

  function removeFromCart(cartKey) {
    state.cart = state.cart.filter((item) => item.cartKey !== cartKey);
    saveJSON(STORAGE_CART, state.cart);
    updateBadges();
    renderCatalog();
    renderCartDrawer();
  }

  function populateCentersDropdown() {
    let options = data.centers;
    if (state.city !== "All") {
      const cityMatches = data.centers.filter((c) => c.city === state.city);
      if (cityMatches.length > 0) options = cityMatches;
    }

    const previous = els.selectedCenter.value;
    els.selectedCenter.innerHTML = options
      .map(
        (c) =>
          `<option value="${escapeHTML(c.id)}">${escapeHTML(c.name)} (${escapeHTML(c.city)})</option>`
      )
      .join("");

    if (options.some((o) => o.id === previous)) {
      els.selectedCenter.value = previous;
    }
  }

  function computePricing() {
    const subtotal = state.cart.reduce((sum, item) => sum + item.price, 0);
    const homeAllowed = state.cart.length > 0 && state.cart.every((item) => item.homeCollection);
    const isHome = homeAllowed && els.visitMode.value === "home";
    const homeFee = isHome && subtotal > 0 && subtotal < 799 ? 99 : 0;
    const discount = state.promoCode === "HEALTH15" ? Math.round(subtotal * 0.15) : 0;
    const total = Math.max(0, subtotal - discount + homeFee);

    return { subtotal, homeAllowed, isHome, homeFee, discount, total };
  }

  function renderCartDrawer() {
    populateCentersDropdown();

    if (state.cart.length === 0) {
      els.cartEmptyMsg.classList.remove("hidden");
      els.cartContent.classList.add("hidden");
      return;
    }

    els.cartEmptyMsg.classList.add("hidden");
    els.cartContent.classList.remove("hidden");

    els.cartItemsList.innerHTML = state.cart
      .map(
        (item) => `
      <div class="cart-item">
        <div>
          <div class="cart-item-title">${escapeHTML(item.title)}</div>
          <div class="cart-item-sub">
            ${escapeHTML(item.categoryLabel)} &bull; ${item.homeCollection ? "Home / Center" : "Center Visit Required"}
          </div>
        </div>
        <div class="cart-item-right">
          <strong>${formatINR(item.price)}</strong>
          <button type="button" class="remove-btn" data-remove-key="${escapeHTML(item.cartKey)}">Remove</button>
        </div>
      </div>
    `
      )
      .join("");

    const homeAllowed = state.cart.every((item) => item.homeCollection);
    const homeOption = els.visitMode.querySelector('option[value="home"]');

    if (!homeAllowed) {
      els.visitMode.value = "center";
      if (homeOption) homeOption.disabled = true;
      els.visitModeNote.textContent =
        "Center visit required because your bag includes imaging (USG/X-Ray/CT/MRI) or a hospital appointment.";
    } else {
      if (homeOption) homeOption.disabled = false;
      els.visitModeNote.textContent =
        "All selected tests support Home Sample Collection (free on orders ₹799+) or Lab Visit.";
    }

    toggleAddressVisibility();
    renderPriceSummary();
  }

  function toggleAddressVisibility() {
    const showAddress = els.visitMode.value === "home";
    els.homeAddressGroup.classList.toggle("hidden", !showAddress);
  }

  function renderPriceSummary() {
    const p = computePricing();
    els.priceSummary.innerHTML = `
      <div class="summary-row">
        <span>Tests / Consultation Subtotal (${state.cart.length})</span>
        <span>${formatINR(p.subtotal)}</span>
      </div>
      ${
        p.discount > 0
          ? `<div class="summary-row" style="color: var(--success); font-weight: 600;">
              <span>Promo Discount (HEALTH15 - 15%)</span>
              <span>-${formatINR(p.discount)}</span>
            </div>`
          : ""
      }
      <div class="summary-row">
        <span>${p.isHome ? "Home Sample Collection Fee" : "Center Visit / Slot Fee"}</span>
        <span>${p.homeFee > 0 ? formatINR(p.homeFee) : "FREE"}</span>
      </div>
      <div class="summary-row summary-total">
        <span>Total Payable</span>
        <span>${formatINR(p.total)}</span>
      </div>
    `;
  }

  function openDrawer() {
    renderCartDrawer();
    els.cartOverlay.classList.remove("hidden");
    els.cartDrawer.classList.remove("hidden");
  }

  function closeDrawer() {
    els.cartOverlay.classList.add("hidden");
    els.cartDrawer.classList.add("hidden");
  }

  function openModal(title, html) {
    els.modalTitle.textContent = title;
    els.modalBody.innerHTML = html;
    els.modalOverlay.classList.remove("hidden");
  }

  function closeModal() {
    els.modalOverlay.classList.add("hidden");
    els.modalBody.innerHTML = "";
  }

  function openTestDetailsModal(svc) {
    const stepsHtml = (svc.whatHappens || [])
      .map((step) => `<li>${escapeHTML(step)}</li>`)
      .join("");

    const inCart = state.cart.some((c) => c.serviceId === svc.id);

    const html = `
      <div class="info-grid">
        <div class="info-box">
          <span>Category &amp; Accreditation</span>
          <strong>${escapeHTML(svc.categoryLabel)} (${escapeHTML(svc.accreditation)})</strong>
        </div>
        <div class="info-box">
          <span>Test Duration</span>
          <strong>${escapeHTML(svc.duration)}</strong>
        </div>
        <div class="info-box">
          <span>Report Delivery</span>
          <strong>${escapeHTML(svc.reportTime)}</strong>
        </div>
        <div class="info-box">
          <span>Collection / Modality</span>
          <strong>${escapeHTML(svc.sampleOrModality)}</strong>
        </div>
      </div>

      <div class="detail-section">
        <h4>Why This Test Is Done</h4>
        <p>${escapeHTML(svc.whyDone)}</p>
      </div>

      <div class="detail-section">
        <h4>What Happens During This Test (Step-by-Step)</h4>
        <ol class="steps-list">${stepsHtml}</ol>
      </div>

      <div class="detail-section">
        <h4>Preparation &amp; Instructions</h4>
        <p>${escapeHTML(svc.preparation)}</p>
      </div>

      <div class="card-footer">
        <div class="price-block">
          <span class="price-now">${formatINR(svc.price)}</span>
          ${svc.mrp > svc.price ? `<span class="price-mrp">${formatINR(svc.mrp)}</span>` : ""}
        </div>
        <button type="button" class="btn btn-primary" id="modalAddBtn">
          ${inCart ? "Already in Booking Bag" : "+ Add to Booking Bag"}
        </button>
      </div>
    `;

    openModal(svc.title, html);

    const addBtn = document.getElementById("modalAddBtn");
    if (addBtn) {
      addBtn.addEventListener("click", () => {
        addServiceById(svc.id);
        closeModal();
        openDrawer();
      });
    }
  }

  function bookDoctorFromHospital(hosp, doc) {
    addItemToCart({
      cartKey: `${hosp.id}::${doc.id}`,
      serviceId: hosp.id,
      title: `${doc.name} (${doc.dept}) — ${hosp.cities[0]}`,
      categoryLabel: "Doctor Consultation",
      qualification: doc.qual,
      hospitalName: hosp.title,
      sittingInfo: `${doc.sittingRoom || "OPD Wing"} • ${doc.sittingTimings || "10 AM - 2 PM"}`,
      price: doc.fee,
      homeCollection: false,
      fastingRequired: false,
      preparation: `${hosp.preparation} Sit Location: ${doc.sittingRoom || "Main OPD"} (${hosp.address})`,
      reportTime: "Confirmed OPD Slot",
      cities: hosp.cities
    });
  }

  function openHospitalModal(hosp) {
    const doctorsHtml = (hosp.doctors || [])
      .map(
        (doc) => `
      <div class="doctor-row">
        <div>
          <h5>${escapeHTML(doc.name)} &bull; <span class="muted">${escapeHTML(doc.dept)}</span></h5>
          <div class="muted">${escapeHTML(doc.qual)}</div>
          <div style="font-size:0.8rem; color: var(--primary-dark); margin-top:0.2rem;">
            <strong>Where they sit:</strong> ${escapeHTML(hosp.title)}, ${escapeHTML(doc.sittingRoom || "Main OPD")} &bull; ${escapeHTML(doc.sittingTimings || "Mon–Sat 10 AM – 2 PM")}
          </div>
        </div>
        <div class="card-actions" style="align-items:center;">
          <strong>${formatINR(doc.fee)}</strong>
          <button type="button" class="btn btn-primary btn-sm" data-book-doc="${escapeHTML(doc.id)}">
            Book Doctor
          </button>
        </div>
      </div>
    `
      )
      .join("");

    const specs = (hosp.specialties || [])
      .map((s) => `<span class="meta-tag">${escapeHTML(s)}</span>`)
      .join("");

    const html = `
      <div class="info-grid">
        <div class="info-box">
          <span>Location</span>
          <strong>${escapeHTML(hosp.address)}</strong>
        </div>
        <div class="info-box">
          <span>Accreditation</span>
          <strong>${escapeHTML(hosp.accreditation)}</strong>
        </div>
        <div class="info-box">
          <span>Emergency Care</span>
          <strong>${hosp.emergency24x7 ? "24x7 Trauma & ICU Open" : "Daycare"}</strong>
        </div>
      </div>

      <div class="detail-section">
        <h4>Key Departments</h4>
        <div class="card-meta">${specs}</div>
      </div>

      <div class="detail-section">
        <h4>Doctors Sitting at This Hospital (Qualification &amp; Chamber)</h4>
        <div class="doctor-list">${doctorsHtml}</div>
      </div>

      <div class="detail-section">
        <h4>Preparation Note</h4>
        <p class="muted">${escapeHTML(hosp.preparation)}</p>
      </div>
    `;

    openModal(hosp.title, html);

    els.modalBody.querySelectorAll("[data-book-doc]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const docId = btn.getAttribute("data-book-doc");
        const doc = (hosp.doctors || []).find((d) => d.id === docId);
        if (!doc) return;

        bookDoctorFromHospital(hosp, doc);
        closeModal();
        openDrawer();
      });
    });
  }

  function renderPassHTML(booking) {
    const billNumber = booking.billNumber || `BILL-${String(booking.bookingId || "UP-2026-1001").replace("BMD-", "")}`;
    const paymentMethod = booking.paymentMethod || "UPI (GPay / PhonePe)";
    const paymentStatus = booking.paymentStatus || "Paid";
    const transactionId = booking.transactionId || `TXN-UP-${String(booking.bookingId || "1001").slice(-4)}`;
    const issuedDate = booking.createdAt ? new Date(booking.createdAt).toLocaleString("en-IN") : booking.date;
    const isPaid = paymentStatus.toLowerCase() === "paid";

    const tableRows = booking.items
      .map(
        (i, idx) => `
      <tr>
        <td>${idx + 1}</td>
        <td>
          <strong>${escapeHTML(i.title)}</strong>
          ${i.qualification ? `<div class="muted" style="font-size:0.78rem;">Qual: ${escapeHTML(i.qualification)}</div>` : ""}
          ${i.sittingInfo ? `<div class="muted" style="font-size:0.78rem;">Chamber: ${escapeHTML(i.sittingInfo)}</div>` : ""}
          <div class="muted" style="font-size:0.78rem;">Prep: ${escapeHTML(i.preparation)}</div>
        </td>
        <td>${formatINR(i.price)}</td>
      </tr>
    `
      )
      .join("");

    return `
      <div class="pass-box">
        <div class="receipt-header">
          <div>
            <div style="font-size:1.1rem; font-weight:800; color:var(--primary-dark);">BookMyDoctor — Official Medical Bill &amp; Receipt</div>
            <div class="muted" style="font-size:0.8rem;">Uttar Pradesh Health &amp; Diagnostics Network &bull; Issued: ${escapeHTML(issuedDate)}</div>
          </div>
          <div style="text-align:right;">
            <span class="status-pill ${booking.status === "Confirmed" ? "status-confirmed" : "status-cancelled"}">
              ${escapeHTML(booking.status)}
            </span>
            <span class="payment-badge ${isPaid ? "payment-paid" : "payment-counter"}" style="margin-left:0.35rem;">
              ${escapeHTML(paymentStatus)}
            </span>
          </div>
        </div>

        <div class="info-grid">
          <div class="info-box">
            <span>Bill / Invoice Number</span>
            <strong style="color:var(--primary-dark);">${escapeHTML(billNumber)}</strong>
          </div>
          <div class="info-box">
            <span>Booking ID</span>
            <strong>${escapeHTML(booking.bookingId)}</strong>
          </div>
          <div class="info-box">
            <span>Payment Method</span>
            <strong>${escapeHTML(paymentMethod)}</strong>
          </div>
          <div class="info-box">
            <span>Transaction / Receipt Ref</span>
            <strong>${escapeHTML(transactionId)}</strong>
          </div>
          <div class="info-box">
            <span>Patient Details</span>
            <strong>${escapeHTML(booking.patient.name)} (${escapeHTML(booking.patient.age)} yrs, ${escapeHTML(booking.patient.gender)})</strong>
          </div>
          <div class="info-box">
            <span>Appointment Date &amp; Slot</span>
            <strong>${escapeHTML(booking.date)} &bull; ${escapeHTML(booking.slot)}</strong>
          </div>
          <div class="info-box">
            <span>Visit Mode</span>
            <strong>${booking.visitMode === "home" ? "Home Sample Collection" : "Center / Hospital Visit"}</strong>
          </div>
          <div class="info-box">
            <span>Hospital / Lab Center</span>
            <strong>${escapeHTML(booking.centerName)}</strong>
          </div>
        </div>

        <div class="detail-section">
          <h4>Itemized Bill &amp; Preparation Checklist</h4>
          <table class="receipt-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Service / Doctor Consultation &amp; Sitting Details</th>
                <th>Amount</th>
              </tr>
            </thead>
            <tbody>
              ${tableRows}
            </tbody>
          </table>
        </div>

        ${
          booking.patient.address
            ? `<p class="muted" style="margin-bottom:0.65rem;"><strong>Home Collection Address:</strong> ${escapeHTML(booking.patient.address)}</p>`
            : ""
        }

        <div class="price-summary" style="margin:0;">
          <div class="summary-row">
            <span>Subtotal</span>
            <span>${formatINR(booking.pricing.subtotal)}</span>
          </div>
          ${
            booking.pricing.discount > 0
              ? `<div class="summary-row" style="color:var(--success);">
                  <span>Promo Discount (HEALTH15)</span>
                  <span>-${formatINR(booking.pricing.discount)}</span>
                </div>`
              : ""
          }
          <div class="summary-row">
            <span>Home Sample Collection Fee</span>
            <span>${booking.pricing.homeFee > 0 ? formatINR(booking.pricing.homeFee) : "FREE"}</span>
          </div>
          <div class="summary-row">
            <span>GST (Medical / Diagnostic Services Exempt)</span>
            <span>₹0</span>
          </div>
          <div class="summary-row summary-total">
            <span>${isPaid ? "Total Amount Paid" : "Total Payable at Counter"}</span>
            <span>${formatINR(booking.pricing.total)}</span>
          </div>
        </div>
      </div>

      <div style="display:flex; gap:0.65rem; margin-top:1rem; justify-content:flex-end; flex-wrap:wrap;" class="no-print">
        <button type="button" class="btn btn-outline" id="viewSampleReportBtn">View Sample Digital Report</button>
        <button type="button" class="btn btn-outline" id="printPassBtn">Print / Save Bill Receipt (PDF)</button>
        <button type="button" class="btn btn-primary" id="viewAllBookingsBtn">View All Bookings</button>
      </div>
    `;
  }

  function buildReportFindings(item) {
    const t = (item.title || "").toLowerCase();
    if (t.includes("cbc") || t.includes("blood") || t.includes("fever")) {
      return `
        <table class="receipt-table">
          <thead><tr><th>Parameter</th><th>Observed Result</th><th>Biological Reference</th><th>Status</th></tr></thead>
          <tbody>
            <tr><td>Hemoglobin (Hb)</td><td>14.2 g/dL</td><td>13.0 – 17.0 g/dL</td><td class="report-flag-normal">Normal</td></tr>
            <tr><td>Total WBC Count</td><td>7,400 /µL</td><td>4,000 – 11,000 /µL</td><td class="report-flag-normal">Normal</td></tr>
            <tr><td>Platelet Count</td><td>2.45 Lakh/µL</td><td>1.50 – 4.50 Lakh/µL</td><td class="report-flag-normal">Normal</td></tr>
            <tr><td>ESR (1st Hour)</td><td>10 mm/hr</td><td>0 – 15 mm/hr</td><td class="report-flag-normal">Normal</td></tr>
          </tbody>
        </table>`;
    }
    if (t.includes("usg") || t.includes("ultrasound") || t.includes("doppler")) {
      return `<p><strong>Radiologist Impression:</strong> Liver normal in size and echotexture; gallbladder distended with no calculi; kidneys, pancreas, spleen &amp; urinary bladder appear normal. <em>(Demo sample preview)</em></p>`;
    }
    if (t.includes("x-ray") || t.includes("ct") || t.includes("mri")) {
      return `<p><strong>Imaging Impression:</strong> Normal anatomical alignment and clear lung fields / soft tissue planes; no acute focal lesion or fracture detected. <em>(Demo sample preview)</em></p>`;
    }
    if (t.includes("ecg") || t.includes("echo") || t.includes("tmt")) {
      return `<p><strong>Cardiac Impression:</strong> Normal Sinus Rhythm (74 bpm), LVEF 60%, normal chamber dimensions &amp; valve motion. <em>(Demo sample preview)</em></p>`;
    }
    return `<p><strong>OPD / Test Summary:</strong> Consultation / screening completed cleanly. Follow-up advised only if symptoms persist. <em>(Demo sample preview)</em></p>`;
  }

  function openSampleReportModal(booking) {
    const sections = booking.items
      .map(
        (item) => `
      <div class="detail-section" style="border-bottom:1px solid var(--border); padding-bottom:0.8rem;">
        <h4>${escapeHTML(item.title)}</h4>
        ${buildReportFindings(item)}
      </div>
    `
      )
      .join("");

    const html = `
      <div class="report-box">
        <div class="receipt-header">
          <div>
            <div style="font-size:1.08rem; font-weight:800; color:#0369a1;">BookMyDoctor UP — Digital Diagnostic Report (Demo Preview)</div>
            <div class="muted" style="font-size:0.8rem;">Booking: ${escapeHTML(booking.bookingId)} &bull; Bill: ${escapeHTML(booking.billNumber || "BILL-UP-2026")} &bull; Center: ${escapeHTML(booking.centerName)}</div>
          </div>
          <span class="status-pill status-confirmed">Verified Preview</span>
        </div>

        <div class="info-grid">
          <div class="info-box"><span>Patient</span><strong>${escapeHTML(booking.patient.name)} (${escapeHTML(booking.patient.age)}y / ${escapeHTML(booking.patient.gender)})</strong></div>
          <div class="info-box"><span>Report Date</span><strong>${escapeHTML(booking.date)}</strong></div>
          <div class="info-box"><span>Lab / Hospital Sign-off</span><strong>MD Pathologist / Radiologist (UP)</strong></div>
        </div>

        ${sections}

        <p class="muted" style="font-size:0.78rem; margin:0;">
          Note: This is a demonstration digital report format showing how BookMyDoctor delivers structured lab &amp; imaging results after sample/scan completion.
        </p>
      </div>
      <div style="display:flex; gap:0.65rem; margin-top:1rem; justify-content:flex-end;" class="no-print">
        <button type="button" class="btn btn-outline" id="printReportBtn">Print / Save Report (PDF)</button>
        <button type="button" class="btn btn-primary" id="backToBillBtn">Back to Bill Receipt</button>
      </div>
    `;

    openModal("Digital Diagnostic Report", html);
    const prBtn = document.getElementById("printReportBtn");
    if (prBtn) prBtn.addEventListener("click", () => window.print());
    const bkBtn = document.getElementById("backToBillBtn");
    if (bkBtn) bkBtn.addEventListener("click", () => openConfirmationModal(booking));
  }

  function openConfirmationModal(booking) {
    openModal("Booking & Payment Receipt", renderPassHTML(booking));

    const repBtn = document.getElementById("viewSampleReportBtn");
    if (repBtn) repBtn.addEventListener("click", () => openSampleReportModal(booking));

    const printBtn = document.getElementById("printPassBtn");
    if (printBtn) printBtn.addEventListener("click", () => window.print());

    const viewBtn = document.getElementById("viewAllBookingsBtn");
    if (viewBtn) viewBtn.addEventListener("click", openMyBookingsModal);
  }

  function openMyBookingsModal() {
    if (state.bookings.length === 0) {
      openModal(
        "My Bookings",
        `<div class="empty-state">
          <h3>No bookings yet</h3>
          <p class="muted">When you book a blood test, USG, X-ray, MRI or hospital doctor, your pass will appear here.</p>
        </div>`
      );
      return;
    }

    const listHtml = state.bookings
      .map(
        (b) => {
          const billNo = b.billNumber || `BILL-${String(b.bookingId || "UP-2026-1001").replace("BMD-", "")}`;
          const payStatus = b.paymentStatus || "Paid";
          return `
      <div class="booking-card">
        <div class="booking-card-head">
          <div>
            <strong>${escapeHTML(billNo)}</strong> &bull;
            <span class="muted">${escapeHTML(b.bookingId)} &bull; ${escapeHTML(b.date)} (${escapeHTML(b.slot)})</span>
          </div>
          <div>
            <span class="payment-badge ${payStatus.toLowerCase() === "paid" ? "payment-paid" : "payment-counter"}">${escapeHTML(payStatus)}</span>
            <span class="status-pill ${b.status === "Confirmed" ? "status-confirmed" : "status-cancelled"}">
              ${escapeHTML(b.status)}
            </span>
          </div>
        </div>
        <p style="margin:0.3rem 0;"><strong>Patient:</strong> ${escapeHTML(b.patient.name)} &bull; <strong>Center:</strong> ${escapeHTML(b.centerName)}</p>
        <p class="muted" style="margin:0.2rem 0 0.6rem;">
          ${b.items.map((i) => escapeHTML(i.title)).join(", ")}
        </p>
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.5rem;">
          <strong>Total: ${formatINR(b.pricing.total)} <span class="muted" style="font-weight:500;">(${escapeHTML(b.paymentMethod || "UPI")})</span></strong>
          <div style="display:flex; gap:0.5rem; flex-wrap:wrap;">
            <button type="button" class="btn btn-outline btn-sm" data-view-booking="${escapeHTML(b.bookingId)}">View Bill &amp; Receipt</button>
            <button type="button" class="btn btn-outline btn-sm" data-view-report="${escapeHTML(b.bookingId)}">Digital Report</button>
            ${
              b.status === "Confirmed"
                ? `<button type="button" class="btn btn-ghost btn-sm" data-toggle-resched="${escapeHTML(b.bookingId)}">Reschedule</button>
                   <button type="button" class="btn btn-danger-outline btn-sm" data-cancel-booking="${escapeHTML(b.bookingId)}">Cancel</button>`
                : ""
            }
          </div>
        </div>
        <div id="resched-${escapeHTML(b.bookingId)}" class="reschedule-box hidden">
          <div>
            <label>New Date</label>
            <input type="date" data-resched-date="${escapeHTML(b.bookingId)}" value="${escapeHTML(b.date)}" min="${new Date().toISOString().split("T")[0]}" />
          </div>
          <div>
            <label>New Time Slot</label>
            <select data-resched-slot="${escapeHTML(b.bookingId)}">
              <option value="07:00 AM - 08:30 AM (Fasting Slot)">07:00 AM - 08:30 AM (Fasting)</option>
              <option value="09:00 AM - 11:00 AM">09:00 AM - 11:00 AM</option>
              <option value="11:30 AM - 01:30 PM">11:30 AM - 01:30 PM</option>
              <option value="02:30 PM - 04:30 PM">02:30 PM - 04:30 PM</option>
              <option value="05:30 PM - 07:30 PM">05:30 PM - 07:30 PM</option>
            </select>
          </div>
          <button type="button" class="btn btn-primary btn-sm" data-save-resched="${escapeHTML(b.bookingId)}">Save Slot</button>
        </div>
      </div>
    `;
        }
      )
      .join("");

    openModal(`My Bookings (${state.bookings.length})`, listHtml);

    els.modalBody.querySelectorAll("[data-view-booking]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-view-booking");
        const found = state.bookings.find((b) => b.bookingId === id);
        if (found) openConfirmationModal(found);
      });
    });

    els.modalBody.querySelectorAll("[data-view-report]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-view-report");
        const found = state.bookings.find((b) => b.bookingId === id);
        if (found) openSampleReportModal(found);
      });
    });

    els.modalBody.querySelectorAll("[data-toggle-resched]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-toggle-resched");
        const box = document.getElementById(`resched-${id}`);
        if (box) box.classList.toggle("hidden");
      });
    });

    els.modalBody.querySelectorAll("[data-save-resched]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.getAttribute("data-save-resched");
        const dateEl = els.modalBody.querySelector(`[data-resched-date="${id}"]`);
        const slotEl = els.modalBody.querySelector(`[data-resched-slot="${id}"]`);
        const newDate = dateEl ? dateEl.value : "";
        const newSlot = slotEl ? slotEl.value : "";
        if (!newDate || !newSlot) return;

        if (state.backendActive && auth) {
          try {
            await auth.apiRequest(`/api/bookings/${encodeURIComponent(id)}/reschedule`, {
              method: "PATCH",
              body: JSON.stringify({ date: newDate, slot: newSlot })
            });
          } catch (err) {
            showToast(err.message || "Could not reschedule booking.");
            return;
          }
        }
        const found = state.bookings.find((b) => b.bookingId === id);
        if (found) {
          found.date = newDate;
          found.slot = newSlot;
          saveJSON(STORAGE_BOOKINGS, state.bookings);
          openMyBookingsModal();
          showToast(`Rescheduled ${id} to ${newDate} (${newSlot})`);
        }
      });
    });

    els.modalBody.querySelectorAll("[data-cancel-booking]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.getAttribute("data-cancel-booking");
        if (state.backendActive && auth) {
          try {
            await auth.apiRequest(`/api/bookings/${encodeURIComponent(id)}/cancel`, {
              method: "PATCH"
            });
          } catch (err) {
            showToast(err.message || "Could not cancel booking.");
            return;
          }
        }
        const found = state.bookings.find((b) => b.bookingId === id);
        if (found) {
          found.status = "Cancelled";
          saveJSON(STORAGE_BOOKINGS, state.bookings);
          updateBadges();
          openMyBookingsModal();
          showToast(`Booking ${id} cancelled.`);
        }
      });
    });
  }

  async function handleBookingSubmit(e) {
    e.preventDefault();
    els.formError.classList.add("hidden");

    if (state.cart.length === 0) return;

    const name = els.patientName.value.trim();
    const age = Number(els.patientAge.value);
    const gender = els.patientGender.value;
    const phone = els.patientPhone.value.replace(/\D/g, "");
    const email = els.patientEmail.value.trim();
    const date = els.bookingDate.value;
    const slot = els.bookingSlot.value;
    const visitMode = els.visitMode.value;
    const address = els.patientAddress.value.trim();
    const centerObj = data.centers.find((c) => c.id === els.selectedCenter.value);

    const showErr = (msg) => {
      els.formError.textContent = msg;
      els.formError.classList.remove("hidden");
    };

    if (!date) return showErr("Please select a preferred appointment date.");
    if (name.length < 2) return showErr("Please enter the patient's full name.");
    if (!Number.isFinite(age) || age < 0 || age > 120 || els.patientAge.value === "") {
      return showErr("Please enter a valid patient age (0-120).");
    }
    if (!gender) return showErr("Please select patient gender.");
    if (phone.length < 10) return showErr("Please enter a valid 10-digit mobile number.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return showErr("Please enter a valid email address for digital reports.");
    }
    if (visitMode === "home" && address.length < 8) {
      return showErr("Please enter your complete home collection address & landmark.");
    }

    const pricing = computePricing();
    const paymentMethod = els.paymentMethod ? els.paymentMethod.value : "UPI (GPay / PhonePe)";
    const isCounter = paymentMethod.toLowerCase().includes("counter");
    const payload = {
      visitMode,
      centerName: centerObj ? `${centerObj.name} (${centerObj.city})` : "BookMyDoctor UP Partner Center",
      date,
      slot,
      paymentMethod,
      items: [...state.cart],
      pricing,
      guestId: auth ? auth.getGuestId() : "guest-up",
      patient: {
        name,
        age,
        gender,
        phone,
        email,
        address: visitMode === "home" ? address : "",
        notes: els.referralNotes.value.trim()
      }
    };

    let booking;
    if (state.backendActive && auth) {
      try {
        const res = await auth.apiRequest("/api/bookings", {
          method: "POST",
          body: JSON.stringify(payload)
        });
        booking = res.booking;
      } catch (err) {
        return showErr(err.message || "Could not save booking to server.");
      }
    } else {
      const randomNum = Math.floor(1000 + Math.random() * 9000);
      const billSuffix = Math.floor(100000 + Math.random() * 900000);
      booking = Object.assign(
        {
          bookingId: `BMD-UP-2026-${randomNum}`,
          billNumber: `BILL-UP-2026-${billSuffix}`,
          paymentStatus: isCounter ? "Pay at Counter" : "Paid",
          transactionId: isCounter ? `CTR-UP-${billSuffix}` : `TXN-UP-${billSuffix}`,
          createdAt: new Date().toISOString(),
          status: "Confirmed"
        },
        payload
      );
    }

    state.bookings.unshift(booking);
    state.cart = [];
    state.promoCode = "";
    els.promoInput.value = "";
    els.promoFeedback.textContent = "";

    saveJSON(STORAGE_BOOKINGS, state.bookings);
    saveJSON(STORAGE_CART, state.cart);

    updateBadges();
    renderCatalog();
    closeDrawer();
    openConfirmationModal(booking);
    showToast(`Confirmed! Booking ID ${booking.bookingId}`);
  }

  function setCategory(cat) {
    state.category = cat;
    els.categoryTabs.querySelectorAll(".cat-tab").forEach((tab) => {
      const active = tab.getAttribute("data-category") === cat;
      tab.classList.toggle("active", active);
      tab.setAttribute("aria-selected", active ? "true" : "false");
    });
    renderCatalog();
  }

  function setSymptom(sym) {
    state.symptom = sym;
    if (els.symptomBar) {
      els.symptomBar.querySelectorAll(".symptom-chip").forEach((chip) => {
        chip.classList.toggle("active", chip.getAttribute("data-symptom") === sym);
      });
    }
    renderCatalog();
  }

  function resetAllFilters() {
    state.category = "all";
    state.city = "All";
    state.search = "";
    state.symptom = "all";
    state.homeOnly = false;
    state.noFastingOnly = false;
    state.sort = "recommended";

    els.cityFilter.value = "All";
    els.searchInput.value = "";
    els.homeCollectionOnly.checked = false;
    els.noFastingOnly.checked = false;
    els.sortSelect.value = "recommended";
    setSymptom("all");

    setCategory("all");
    renderPartners();
  }

  function initEvents() {
    // Set default date = today
    const todayStr = new Date().toISOString().split("T")[0];
    els.bookingDate.min = todayStr;
    els.bookingDate.value = todayStr;

    els.cityFilter.addEventListener("change", () => {
      state.city = els.cityFilter.value;
      renderCatalog();
      renderPartners();
    });

    els.heroSearchForm.addEventListener("submit", (e) => {
      e.preventDefault();
      state.search = els.searchInput.value;
      renderCatalog();
      document.getElementById("catalog").scrollIntoView({ behavior: "smooth" });
    });

    els.searchInput.addEventListener("input", () => {
      state.search = els.searchInput.value;
      renderCatalog();
    });

    document.querySelectorAll("[data-search]").forEach((chip) => {
      chip.addEventListener("click", () => {
        const term = chip.getAttribute("data-search");
        els.searchInput.value = term;
        state.search = term;
        setCategory("all");
        document.getElementById("catalog").scrollIntoView({ behavior: "smooth" });
      });
    });

    document.querySelectorAll("[data-quick-cat]").forEach((link) => {
      link.addEventListener("click", () => {
        const cat = link.getAttribute("data-quick-cat");
        setCategory(cat);
      });
    });

    els.categoryTabs.addEventListener("click", (e) => {
      const tab = e.target.closest(".cat-tab");
      if (!tab) return;
      setCategory(tab.getAttribute("data-category"));
    });

    if (els.symptomBar) {
      els.symptomBar.addEventListener("click", (e) => {
        const chip = e.target.closest(".symptom-chip");
        if (!chip) return;
        setSymptom(chip.getAttribute("data-symptom"));
      });
    }

    els.homeCollectionOnly.addEventListener("change", () => {
      state.homeOnly = els.homeCollectionOnly.checked;
      renderCatalog();
    });

    els.noFastingOnly.addEventListener("change", () => {
      state.noFastingOnly = els.noFastingOnly.checked;
      renderCatalog();
    });

    els.sortSelect.addEventListener("change", () => {
      state.sort = els.sortSelect.value;
      renderCatalog();
    });

    els.resetFiltersBtn.addEventListener("click", resetAllFilters);
    els.clearEmptyBtn.addEventListener("click", resetAllFilters);

    // Delegated card actions
    els.catalogGrid.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-action]");
      if (!btn) return;
      const action = btn.getAttribute("data-action");
      const id = btn.getAttribute("data-id");

      const docItem = getDoctorDirectoryItems().find((d) => d.id === id);
      if (docItem) {
        if (action === "details") {
          openHospitalModal(docItem.hospObj);
        } else if (action === "book") {
          bookDoctorFromHospital(docItem.hospObj, docItem.docObj);
          openDrawer();
        }
        return;
      }

      const svc = data.services.find((s) => s.id === id);
      if (!svc) return;

      if (action === "details") {
        if (svc.category === "hospital") {
          openHospitalModal(svc);
        } else {
          openTestDetailsModal(svc);
        }
      } else if (action === "book") {
        addServiceById(id);
      }
    });

    // Cart Drawer events
    els.openCartBtn.addEventListener("click", openDrawer);
    els.cartOverlay.addEventListener("click", closeDrawer);
    document.querySelectorAll("[data-close-drawer]").forEach((b) => {
      b.addEventListener("click", closeDrawer);
    });

    els.cartItemsList.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-remove-key]");
      if (!btn) return;
      removeFromCart(btn.getAttribute("data-remove-key"));
    });

    els.visitMode.addEventListener("change", () => {
      toggleAddressVisibility();
      renderPriceSummary();
    });

    els.applyPromoBtn.addEventListener("click", () => {
      const code = els.promoInput.value.trim().toUpperCase();
      if (code === "HEALTH15") {
        state.promoCode = "HEALTH15";
        els.promoFeedback.textContent = "HEALTH15 applied — 15% discount unlocked!";
        els.promoFeedback.style.color = "var(--success)";
      } else {
        state.promoCode = "";
        els.promoFeedback.textContent = "Invalid promo code. Try HEALTH15.";
        els.promoFeedback.style.color = "var(--danger)";
      }
      renderPriceSummary();
    });

    els.bookingForm.addEventListener("submit", handleBookingSubmit);

    // Modal events
    els.openBookingsBtn.addEventListener("click", openMyBookingsModal);
    els.closeModalBtn.addEventListener("click", closeModal);
    els.modalOverlay.addEventListener("click", (e) => {
      if (e.target === els.modalOverlay) closeModal();
    });

    if (els.logoutBtn) {
      els.logoutBtn.addEventListener("click", async () => {
        if (auth) await auth.logoutUser();
        state.user = null;
        renderAuthHeader();
        if (state.backendActive) {
          await syncBookingsFromBackend();
        }
        showToast("Signed out.");
      });
    }

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        closeModal();
        closeDrawer();
      }
    });
  }

  function renderAuthHeader() {
    if (!els.authGuestLinks || !els.authUserControls) return;
    if (state.user) {
      els.authGuestLinks.classList.add("hidden");
      els.authUserControls.classList.remove("hidden");
      els.headerUserName.textContent = `${state.user.full_name} (${state.user.city})`;

      // Pre-fill booking form fields if empty
      if (!els.patientName.value) els.patientName.value = state.user.full_name || "";
      if (!els.patientPhone.value) els.patientPhone.value = state.user.phone || "";
      if (!els.patientEmail.value) els.patientEmail.value = state.user.email || "";
    } else {
      els.authGuestLinks.classList.remove("hidden");
      els.authUserControls.classList.add("hidden");
    }
  }

  async function syncBookingsFromBackend() {
    if (!state.backendActive || !auth) return;
    try {
      const res = await auth.apiRequest("/api/bookings", { method: "GET" });
      state.bookings = res.bookings || [];
      updateBadges();
    } catch {
      // Keep local fallback if request fails
    }
  }

  async function initBackend() {
    if (!auth || !auth.isHttpOrigin()) return;
    try {
      const health = await auth.apiRequest("/api/health", { method: "GET" });
      if (health && health.ok) {
        state.backendActive = true;
        const catalogRes = await auth.apiRequest("/api/catalog", { method: "GET" });
        if (catalogRes && Array.isArray(catalogRes.centers) && catalogRes.centers.length) {
          data.centers = catalogRes.centers;
        }
        if (catalogRes && Array.isArray(catalogRes.services) && catalogRes.services.length) {
          data.services = catalogRes.services;
        }
        state.user = await auth.syncSessionFromServer();
        renderAuthHeader();
        await syncBookingsFromBackend();
        renderCatalog();
        renderPartners();
      }
    } catch {
      // Running as static file or backend offline — falls back smoothly to BMD_DATA + localStorage
    }
  }

  function init() {
    initEvents();
    renderAuthHeader();
    updateBadges();
    renderCatalog();
    renderPartners();
    initBackend();
  }

  init();
})();
