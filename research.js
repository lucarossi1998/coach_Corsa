(function () {
  const $ = (id) => document.getElementById(id);
  let currentResults = [];
  let dependencies = null;

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function cleanText(value) {
    return String(value || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  }
  function normDoi(value) {
    return String(value || "").toLowerCase().trim().replace(/^https?:\/\/(dx\.)?doi\.org\//, "").replace(/^doi:\s*/, "");
  }
  function extractDoi(text) {
    const match = String(text || "").match(/10\.\d{4,9}\/[^\s"'<>]+/i);
    return match ? normDoi(match[0].replace(/[).,;]+$/, "")) : "";
  }
  function identifiers(record) {
    const parts = [record.doi, record.sourceDoi, record.sourceUrl, record.sourceTitle];
    (record.previousSources || []).forEach((s) => parts.push(s.doi, s.url, s.title));
    (record.relatedSources || []).forEach((s) => parts.push(s.doi, s.url, s.title));
    const doi = normDoi(record.doi || record.sourceDoi || parts.map(extractDoi).find(Boolean) || "");
    const pmidMatch = parts.join(" ").match(/(?:pubmed\.ncbi\.nlm\.nih\.gov\/|article\/MED\/|PMID[:\s]+)(\d+)/i);
    return { doi, pmid: String(record.pmid || record.sourcePmid || (pmidMatch ? pmidMatch[1] : "")) };
  }
  function yearOf(record) {
    if (Number(record.sourceYear || record.pubYear)) return Number(record.sourceYear || record.pubYear);
    const match = String(record.sourceTitle || "").match(/\b(19|20)\d{2}\b/);
    return match ? Number(match[0]) : 0;
  }
  function words(value) {
    const stop = new Set(("the and for with from that this these those into about using use based study studies article review systematic meta analysis training runner runners running endurance marathon performance effects effect intensity distribution in on of to a an or by as is are was were be its their at after before over under through between during delle della degli delle per con senza una uno il lo la gli le e di da in su che come nel nella alla alle ai agli dei del dell un uno una anche più meno").split(/\s+/));
    return new Set(String(value || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").match(/[a-z0-9]{3,}/g)?.filter((w) => !stop.has(w)) || []);
  }
  function similarity(a, b) {
    const aa = words(a), bb = words(b);
    if (!aa.size || !bb.size) return { score: 0, common: 0 };
    let common = 0;
    aa.forEach((word) => { if (bb.has(word)) common++; });
    return { score: common / Math.sqrt(aa.size * bb.size), common };
  }
  function articleUrl(article) {
    if (article.doi) return "https://doi.org/" + encodeURI(article.doi);
    if (article.pmid) return "https://europepmc.org/article/MED/" + encodeURIComponent(article.pmid);
    if (article.pmcid) return "https://europepmc.org/articles/" + encodeURIComponent(article.pmcid);
    return "https://europepmc.org/search?query=" + encodeURIComponent(article.title || "");
  }
  function articleYear(article) {
    const match = String(article.firstPublicationDate || "").match(/(19|20)\d{2}/);
    return Number(article.pubYear || (match && match[0]) || 0);
  }
  function citation(article) {
    const author = String(article.authorString || "Autori non indicati").split(",")[0];
    const year = articleYear(article);
    const journal = article.journalTitle || article.journalInfo?.journal?.title || "Pubblicazione";
    return [author, year || "", journal].filter(Boolean).join(" · ");
  }
  function isRetracted(article) {
    return article.isRetracted === true || String(article.isRetracted || "").toLowerCase() === "y" || String(article.isRetracted || "").toLowerCase() === "true";
  }
  function classify(article, library) {
    const ids = { doi: normDoi(article.doi), pmid: String(article.pmid || "") };
    let exact = null, best = null, bestScore = 0;
    const paperText = [article.title, article.abstractText].filter(Boolean).join(" ");
    for (const item of library) {
      const current = identifiers(item);
      if ((ids.doi && current.doi && ids.doi === current.doi) || (ids.pmid && current.pmid && ids.pmid === current.pmid)) {
        exact = item;
        break;
      }
      const score = similarity(paperText, [item.title, item.category, item.summary, item.structure, item.tags, item.sourceTitle].join(" "));
      if (score.common >= 2 && score.score > bestScore) { best = item; bestScore = score.score; }
    }
    const match = exact || (bestScore >= 0.16 ? best : null);
    const newYear = articleYear(article);
    const oldYear = match ? yearOf(match) : 0;
    return {
      exact,
      match,
      score: bestScore,
      newer: Boolean(match && newYear && oldYear && newYear > oldYear),
      noOldDate: Boolean(match && !oldYear),
      retracted: isRetracted(article)
    };
  }
  function makeCard(article, index, library) {
    const status = classify(article, library);
    let statusText = "NUOVO STUDIO";
    let statusClass = "new";
    if (status.retracted) { statusText = "RITRATTATO"; statusClass = "warning"; }
    else if (status.exact) { statusText = "GIÀ PRESENTE"; statusClass = "duplicate"; }
    else if (status.newer) { statusText = "POSSIBILE AGGIORNAMENTO"; statusClass = "update"; }
    else if (status.match) { statusText = "TEMA COLLEGATO"; statusClass = "related"; }
    const year = articleYear(article);
    const abstract = cleanText(article.abstractText || "Abstract non disponibile.") ;
    const abstractPreview = abstract.length > 420 ? abstract.slice(0, 420) + "…" : abstract;
    const matchLine = status.match ? '<p class="research-match">Confrontato con: <strong>' + esc(status.match.title) + '</strong>' + (status.newer ? ' · pubblicazione più recente (' + year + ' vs ' + (yearOf(status.match) || "anno non rilevato") + ')' : '') + '</p>' : "";
    let actions = "";
    if (!status.retracted) {
      actions += '<button type="button" data-research-action="copy-summary" data-research-index="' + index + '">▤ Prepara riassunto scientifico</button>';
    }
    if (!status.retracted && !status.exact) {
      actions += '<button type="button" data-research-action="save" data-research-index="' + index + '">＋ Salva come studio</button>';
      if (status.match && status.newer) {
        actions += '<button type="button" data-research-action="replace" data-research-index="' + index + '" data-target-id="' + esc(status.match.id) + '">Sostituisci riferimento</button>';
      } else if (status.match) {
        actions += '<button type="button" data-research-action="related" data-research-index="' + index + '" data-target-id="' + esc(status.match.id) + '">Aggiungi come fonte</button>';
      }
    }
    const types = Array.isArray(article.pubTypeList) ? article.pubTypeList.map((x) => typeof x === "string" ? x : x?.pubType || "").filter(Boolean).join(", ") : "";
    return '<article class="research-result">' +
      '<div class="research-result-top"><span class="research-status ' + statusClass + '">' + statusText + '</span><span class="research-year">' + (year || "Anno n.d.") + '</span></div>' +
      '<h4>' + esc(cleanText(article.title || "Titolo non disponibile")) + '</h4>' +
      '<p class="research-meta">' + esc(citation(article)) + (types ? " · " + esc(types) : "") + '</p>' +
      matchLine + '<p class="research-abstract">' + esc(abstractPreview) + '</p>' +
      '<div class="research-result-foot"><a href="' + esc(articleUrl(article)) + '" target="_blank" rel="noopener">Apri pubblicazione ↗</a>' +
      (article.doi ? '<span>DOI: ' + esc(article.doi) + '</span>' : (article.pmid ? '<span>PMID: ' + esc(article.pmid) + '</span>' : "")) + '</div>' +
      (actions ? '<div class="research-actions">' + actions + '</div>' : (status.retracted ? '<p class="research-warning-note">Non importare né usare questa pubblicazione come riferimento operativo. Verifica l’avviso editoriale.</p>' : status.exact ? '<p class="research-warning-note">La pubblicazione è già presente nella libreria: non verrà duplicata.</p>' : "")) +
      '</article>';
  }
  async function renderResults() {
    const list = $("researchResults");
    if (!list) return;
    if (!currentResults.length) { list.innerHTML = ""; return; }
    const library = await dependencies.allLibrary();
    list.innerHTML = currentResults.map((article, i) => makeCard(article, i, library)).join("");
  }
  function abstractFromInvertedIndex(index) {
    if (!index || typeof index !== "object") return "";
    const words = [];
    Object.entries(index).forEach(([word, positions]) => {
      (positions || []).forEach((position) => { words[position] = word; });
    });
    return words.filter(Boolean).join(" ");
  }
  function mapOpenAlex(work) {
    const authors = (work.authorships || []).map((a) => a.author?.display_name).filter(Boolean);
    const doi = String(work.doi || "").replace(/^https?:\\/\\/doi\\.org\\//i, "");
    const source = work.primary_location?.source?.display_name || work.host_venue?.display_name || "";
    const abstractText = abstractFromInvertedIndex(work.abstract_inverted_index);
    return {
      title: work.title || "Titolo non disponibile",
      authorString: authors.join(", "),
      pubYear: work.publication_year || "",
      firstPublicationDate: work.publication_date || "",
      journalTitle: source,
      doi,
      pmid: work.ids?.pmid ? String(work.ids.pmid).split("/").pop() : "",
      pmcid: work.ids?.pmcid ? String(work.ids.pmcid).split("/").pop() : "",
      abstractText,
      pubTypeList: work.type ? [work.type] : [],
      openAlexId: work.id || "",
      sourceDatabase: "OpenAlex"
    };
  }
  async function search() {
    const queryInput = $("researchQuery");
    const status = $("researchStatus");
    const list = $("researchResults");
    const raw = queryInput.value.trim().replace(/[\\r\\n]+/g, " ");
    if (raw.length < 3) { status.textContent = "Inserisci almeno 3 caratteri per avviare la ricerca."; return; }
    status.textContent = "Ricerca in corso su Europe PMC e OpenAlex…";
    list.innerHTML = "";
    const yearRange = Number($("researchYears").value || 5);
    const currentYear = new Date().getFullYear();
    const fromYear = yearRange === 0 ? 1900 : Math.max(1900, currentYear - yearRange + 1);
    const apiQuery = "(" + raw + ") AND PUB_YEAR:[" + fromYear + " TO " + currentYear + "] sort_date:y";
    const epmcUrl = new URL("https://www.ebi.ac.uk/europepmc/webservices/rest/search");
    epmcUrl.searchParams.set("query", apiQuery);
    epmcUrl.searchParams.set("format", "json");
    epmcUrl.searchParams.set("resultType", "core");
    epmcUrl.searchParams.set("pageSize", "25");
    epmcUrl.searchParams.set("synonym", "true");
    const openAlexUrl = new URL("https://api.openalex.org/works");
    openAlexUrl.searchParams.set("search", raw);
    openAlexUrl.searchParams.set("per-page", "25");
    openAlexUrl.searchParams.set("sort", "relevance_score:desc");
    openAlexUrl.searchParams.set("select", "id,doi,title,publication_year,publication_date,authorships,primary_location,host_venue,abstract_inverted_index,type,ids");
    if (yearRange !== 0) openAlexUrl.searchParams.set("filter", "from_publication_date:" + fromYear + "-01-01,to_publication_date:" + currentYear + "-12-31");
    const results = await Promise.allSettled([
      fetch(epmcUrl.toString(), { headers: { "Accept": "application/json" } }).then((response) => {
        if (!response.ok) throw new Error("Europe PMC HTTP " + response.status);
        return response.json();
      }),
      fetch(openAlexUrl.toString(), { headers: { "Accept": "application/json" } }).then((response) => {
        if (!response.ok) throw new Error("OpenAlex HTTP " + response.status);
        return response.json();
      })
    ]);
    const epmc = results[0].status === "fulfilled" ? results[0].value : null;
    const openAlex = results[1].status === "fulfilled" ? results[1].value : null;
    const epmcItems = (epmc?.resultList?.result || []).map((item) => ({ ...item, sourceDatabase: "Europe PMC" }));
    const openAlexItems = (openAlex?.results || []).map(mapOpenAlex);
    const merged = [];
    const seen = new Set();
    [...epmcItems, ...openAlexItems].forEach((item) => {
      const key = normDoi(item.doi) || (item.pmid ? "pmid:" + item.pmid : "") || String(item.title || "").toLowerCase();
      if (!key || seen.has(key)) return;
      seen.add(key);
      merged.push(item);
    });
    currentResults = merged.slice(0, 40);
    await renderResults();
    if (!epmc && !openAlex) {
      currentResults = [];
      status.textContent = "Le banche dati non sono raggiungibili da questo browser. Puoi comunque aprire la ricerca web esterna.";
      const fallback = "https://www.google.com/search?q=" + encodeURIComponent(raw + " running training research study");
      list.innerHTML = '<a class="research-fallback" href="' + esc(fallback) + '" target="_blank" rel="noopener">Cerca sul web ↗</a>';
      return;
    }
    const total = (Number(epmc?.hitCount) || 0) + (Number(openAlex?.meta?.count) || 0);
    const sources = [epmc ? "Europe PMC" : "", openAlex ? "OpenAlex" : ""].filter(Boolean).join(" e ");
    status.textContent = "Trovati circa " + total.toLocaleString("it-IT") + " risultati nelle banche dati (" + sources + "); mostrati fino a " + currentResults.length + " risultati unificati e confrontati con la libreria locale. OpenAlex amplia la ricerca anche a parole chiave e pubblicazioni in più lingue.";
  }
  function makeStudy(article) {
    const year = articleYear(article);
    const paperId = article.doi ? "paper-" + normDoi(article.doi).replace(/[^a-z0-9]+/g, "-") : "paper-" + (article.pmid || crypto.randomUUID());
    return {
      id: paperId,
      kind: "research",
      category: "Ricerca scientifica",
      title: cleanText(article.title || "Pubblicazione senza titolo"),
      level: "Fonte bibliografica · da valutare",
      summary: cleanText(article.abstractText || "Abstract non disponibile."),
      structure: "Citazione: " + citation(article) + (article.doi ? "\nDOI: " + article.doi : "") + (article.pmid ? "\nPMID: " + article.pmid : ""),
      adaptation: "Scheda bibliografica importata da Europe PMC. Valutare disegno dello studio, campione, limiti e pertinenza prima di modificare il programma di allenamento.",
      sourceTitle: citation(article),
      sourceUrl: articleUrl(article),
      sourceYear: year,
      sourceDoi: normDoi(article.doi),
      sourcePmid: String(article.pmid || ""),
      doi: normDoi(article.doi),
      pmid: String(article.pmid || ""),
      pmcid: String(article.pmcid || ""),
      publicationType: Array.isArray(article.pubTypeList) ? article.pubTypeList.map((x) => typeof x === "string" ? x : x?.pubType || "").join(", ") : "",
      publicationDate: article.firstPublicationDate || "",
      evidenceStatus: "da-valutare",
      tags: "studio ricerca scientifica " + cleanText(article.title || "").toLowerCase(),
      builtin: false,
      importedFrom: "Europe PMC",
      createdAt: new Date().toISOString()
    };
  }
  async function handleAction(button) {
    const article = currentResults[Number(button.dataset.researchIndex)];
    if (!article) return;
    const action = button.dataset.researchAction;
    if (isRetracted(article)) return;
    if (action === "copy-summary") {
      const prompt = [
        "Agisci come assistente di lettura scientifica per il progetto RIMINI MARATHON 2027.",
        "Prepara un riassunto scientifico in italiano basandoti ESCLUSIVAMENTE sui dati bibliografici e sul testo della fonte riportati qui sotto.",
        "Non inventare campione, protocollo, risultati, statistiche, limiti o conclusioni. Se un dato non è presente scrivi: Informazione non disponibile nella fonte consultata.",
        "Distingui chiaramente: risultati riportati dagli autori, interpretazione prudente e possibile rilevanza per la corsa/maratona. Non trasformare associazioni in causalità e non dare prescrizioni individuali.",
        "Struttura obbligatoria: 1) Obiettivo; 2) Disegno e metodo; 3) Partecipanti/campione; 4) Risultati principali; 5) Conclusioni degli autori; 6) Limiti dichiarati o non valutabili; 7) Possibile applicazione alla corsa; 8) Valutazione della solidità e pertinenza delle evidenze.",
        "Chiudi con le fonti consultate e link diretti. Se hai consultato solo l'abstract, dichiaralo in apertura e non presentare il testo come analisi dell'articolo integrale.",
        "",
        "TITOLO: " + cleanText(article.title || ""),
        "AUTORI: " + (article.authorString || "Non indicati"),
        "ANNO: " + articleYear(article),
        "RIVISTA: " + (article.journalTitle || article.journalInfo?.journal?.title || "Non indicata"),
        "TIPO PUBBLICAZIONE: " + (Array.isArray(article.pubTypeList) ? article.pubTypeList.map(x => typeof x === "string" ? x : x?.pubType || "").filter(Boolean).join(", ") : "Non indicato"),
        "DOI: " + (article.doi || "Non disponibile"),
        "PMID: " + (article.pmid || "Non disponibile"),
        "PMCID: " + (article.pmcid || "Non disponibile"),
        "LINK: " + articleUrl(article),
        "",
        "ABSTRACT DISPONIBILE:",
        cleanText(article.abstractText || "Abstract non disponibile in Europe PMC.")
      ].join("\n");
      try {
        await navigator.clipboard.writeText(prompt);
        $("researchStatus").textContent = "Richiesta copiata. Apri ChatGPT, incollala e genera il riassunto. Poi torna alla scheda dello studio e incolla il risultato nel campo Riassunto scientifico.";
      } catch (error) {
        $("researchStatus").textContent = "Copia automatica non disponibile in questo browser. Riprova dalla versione web installata o copia manualmente i dati della pubblicazione.";
      }
      return;
    }
    const library = await dependencies.allLibrary();
    const identifiersNow = { doi: normDoi(article.doi), pmid: String(article.pmid || "") };
    const exact = library.find((item) => {
      const ids = identifiers(item);
      return (identifiersNow.doi && ids.doi === identifiersNow.doi) || (identifiersNow.pmid && ids.pmid === identifiersNow.pmid);
    });
    if (action === "save") {
      if (exact) { $("researchStatus").textContent = "Questa pubblicazione è già presente: nessun duplicato creato."; await renderResults(); return; }
      await dependencies.writeItem("library", makeStudy(article));
      $("researchStatus").textContent = "Studio salvato nella libreria. La scheda è bibliografica e non modifica il programma.";
    } else {
      const target = library.find((item) => item.id === button.dataset.targetId);
      if (!target) { $("researchStatus").textContent = "La scheda collegata non è più disponibile. Ripeti il confronto."; return; }
      const newSource = { title: citation(article), url: articleUrl(article), year: articleYear(article), doi: normDoi(article.doi), pmid: String(article.pmid || ""), addedAt: new Date().toISOString(), provider: "Europe PMC" };
      if (action === "replace") {
        if (!Array.isArray(target.previousSources)) target.previousSources = [];
        if (target.sourceTitle || target.sourceUrl) {
          target.previousSources.push({ title: target.sourceTitle || "Fonte precedente", url: target.sourceUrl || "", year: yearOf(target), doi: target.sourceDoi || target.doi || "", pmid: target.sourcePmid || target.pmid || "", archivedAt: new Date().toISOString() });
        }
        target.sourceTitle = newSource.title;
        target.sourceUrl = newSource.url;
        target.sourceYear = newSource.year;
        target.sourceDoi = newSource.doi;
        target.sourcePmid = newSource.pmid;
        target.doi = newSource.doi;
        target.pmid = newSource.pmid;
        target.referenceUpdatedAt = new Date().toISOString();
        target.referenceUpdateNote = "Riferimento bibliografico sostituito manualmente dopo confronto con una pubblicazione più recente. Struttura e note della scheda sono state mantenute.";
        await dependencies.writeItem("library", target);
        $("researchStatus").textContent = "Riferimento aggiornato. La fonte precedente è conservata nella cronologia; contenuti e indicazioni della scheda non sono stati riscritti.";
      } else {
        if (!Array.isArray(target.relatedSources)) target.relatedSources = [];
        const alreadyRelated = target.relatedSources.some((s) => (newSource.doi && normDoi(s.doi) === newSource.doi) || (newSource.pmid && String(s.pmid || "") === newSource.pmid));
        if (!alreadyRelated) target.relatedSources.push(newSource);
        await dependencies.writeItem("library", target);
        $("researchStatus").textContent = "Fonte aggiunta alla scheda senza sostituire quella principale.";
      }
    }
    await dependencies.renderLibrary();
    await renderResults();
  }
  function init(args) {
    dependencies = args;
    $("researchForm")?.addEventListener("submit", (event) => { event.preventDefault(); search(); });
    $("researchResults")?.addEventListener("click", (event) => {
      const button = event.target.closest("[data-research-action]");
      if (button) handleAction(button).catch((error) => { $("researchStatus").textContent = "Operazione non riuscita: " + error.message; });
    });
  }
  window.ResearchIntelligence = { init };
})();