use super::SuggestionCategory;

/// Classify selected text into relevant suggestion categories.
///
/// Returns up to 4 contextual suggestions + AskAbout (always last).
pub fn classify(text: &str) -> Vec<SuggestionCategory> {
    let mut results = Vec::with_capacity(5);
    let text = text.trim();

    if text.len() < 3 {
        let categories = vec![SuggestionCategory::AskAbout];
        eprintln!("[pointer] classifier: text too short ({}b) -> 1 category", text.len());
        return categories;
    }

    // Code detection
    if contains_code(text) {
        results.push(SuggestionCategory::ExplainCode);
        if could_have_bug(text) {
            results.push(SuggestionCategory::FixCode);
        }
    }

    // Grammar/spelling detection
    if !contains_code(text) {
        let grammar_level = grammar_issue_score(text);
        if grammar_level >= 2 {
            results.push(SuggestionCategory::FixGrammar);
        }
        let spelling_count = spelling_mistakes(text);
        if spelling_count > 0 {
            results.push(SuggestionCategory::FixSpelling);
        }
        if grammar_level >= 1 || spelling_count >= 1 {
            results.push(SuggestionCategory::ImproveWriting);
        }
    }

    // Email detection
    if looks_like_draft_email(text) {
        results.push(SuggestionCategory::WriteEmail);
    }

    // Long text → summarize
    if text.len() > 120 && !contains_code(text) {
        results.push(SuggestionCategory::Summarize);
    }

    // Short text → search
    if text.len() < 40 && !contains_code(text) {
        results.push(SuggestionCategory::SearchWeb);
    }

    // Foreign language hint
    if has_non_ascii(text) && !contains_code(text) {
        results.push(SuggestionCategory::Translate);
    }

    // Continue writing — for single-line text that ends mid-sentence
    if !contains_code(text) && text.len() < 280 && !text.contains('\n') {
        let ends_open = !text.ends_with('.') && !text.ends_with('!') && !text.ends_with('?');
        let not_too_short = text.len() > 20;
        if ends_open && not_too_short {
            results.push(SuggestionCategory::ContinueWriting);
        }
    }

    // Explain — for non-trivial non-code text worth understanding
    if !contains_code(text) && text.len() >= 40 && text.len() <= 500 {
        results.push(SuggestionCategory::Explain);
    }

    // Dedup and limit to 4 before AskAbout
    results.dedup_by(|a, b| a == b);
    results.truncate(4);
    results.push(SuggestionCategory::AskAbout);
    eprintln!("[pointer] classifier: text({}b) -> {} categories: {:?}", text.len(), results.len(), results.iter().map(|c| format!("{:?}", c)).collect::<Vec<_>>());
    results
}

// ── Code detection ──────────────────────────────────────────────

fn contains_code(text: &str) -> bool {
    let lines: Vec<&str> = text.lines().collect();

    // Check for syntax patterns
    let code_patterns = [
        "fn ", "let ", "if ", "else ", "for ", "while ", "match ", "return",
        "impl ", "trait ", "struct ", "enum ", "pub ", "use ", "mod ",
        "import ", "def ", "class ", "function ", "=>", "-> ", "::",
        "console.log", "print(", "println!", "function(",
        "```", "    //", "    #", "/*", "*/",
    ];

    let pattern_count = code_patterns.iter().filter(|pat| text.contains(*pat)).count();

    // Check if lines look like code (indentation + syntax)
    let code_lines = lines.iter().filter(|line| {
        line.starts_with("    ") || line.starts_with('\t') ||
        line.contains('{') || line.contains('}') ||
        line.contains(';') || line.contains("=>") ||
        line.ends_with(':')
    }).count();

    pattern_count >= 2 || (code_lines >= 2 && lines.len() >= 3)
}

fn could_have_bug(text: &str) -> bool {
    let bug_indicators = [
        "undefined", "null", "error", "bug", "crash", "broken",
        "TODO", "FIXME", "HACK", "// ", "# ",
    ];
    bug_indicators.iter().any(|i| text.contains(i))
}

// ── Grammar detection (rule-based scoring) ──────────────────────

fn grammar_issue_score(text: &str) -> u32 {
    let lower = text.to_lowercase();
    let mut score = 0u32;

    // Common grammar errors
    let grammar_issues: [(&str, &str, &str); 13] = [
        ("their", "there", "they're"),
        ("your", "you're", ""),
        ("its", "it's", ""),
        ("whose", "who's", ""),
        ("affect", "effect", ""),
        ("then", "than", ""),
        ("to", "too", "two"),
        ("loose", "lose", ""),
        ("alot", "a lot", ""),
        ("could of", "could have", ""),
        ("should of", "should have", ""),
        ("would of", "would have", ""),
        ("i ", "I ", ""),       // lowercase "i" at start of word
    ];

    for &patterns in &grammar_issues {
        for p in [patterns.0, patterns.1, patterns.2] {
            if !p.is_empty() && lower.contains(p) {
                score += 1;
            }
        }
    }

    // Capitalization after period
    if text.contains(". ") || text.contains(".\n") {
        score += 1;
    }

    score
}

fn spelling_mistakes(text: &str) -> u32 {
    let words: Vec<&str> = text
        .split(|c: char| !c.is_alphanumeric() && c != '\'')
        .filter(|w| w.len() >= 3)
        .collect();

    let mut count = 0;
    for word in &words {
        if COMMON_MISSPELLINGS.contains(word) {
            count += 1;
        }
    }
    count
}

// ── Email detection ─────────────────────────────────────────────

fn looks_like_draft_email(text: &str) -> bool {
    let lower = text.to_lowercase();
    let email_indicators = [
        "dear", "hi ", "hey ", "hello", "to:", "from:",
        "subject:", "regards", "sincerely", "thanks,",
        "best,", "cheers,", "yours,",
    ];
    let count = email_indicators.iter().filter(|i| lower.contains(*i)).count();
    count >= 2 || (count >= 1 && text.len() > 50)
}

// ── Non-ASCII detection ─────────────────────────────────────────

fn has_non_ascii(text: &str) -> bool {
    text.chars().any(|c| c > '\u{007F}')
}

// ── Common misspellings (curated set) ───────────────────────────

const COMMON_MISSPELLINGS: &[&str] = &[
    "accomodate", "achive", "adress", "alot", "allegience", "amateur",
    "apparant", "apparrent", "arguement", "assasination", "assistent",
    "basicly", "beggining", "beleive", "bizzare", "buisness", "calender",
    "camouflage", "catagory", "cemetary", "changeable", "choosen",
    "commitee", "concensus", "concious", "connosseur", "conversation",
    "curiousity", "daquerreotype", "decieve", "definately", "deliberatly",
    "desparate", "dilema", "disapoint", "disipline", "dissapear",
    "dissappear", "dissapoint", "eigth", "embarass", "enviroment",
    "espresso", "exagerate", "excell", "exellent", "existance",
    "experiance", "extraterrestial", "facinate", "familiar", "febuary",
    "florescent", "fourty", "freind", "fulfill", "gaurantee", "glamourous",
    "government", "grammer", "grovelling", "harras", "harrass", "hemmorhage",
    "heroe", "hierachy", "hygenic", "hypocracy", "idiosyncracy",
    "immediatly", "incidently", "independant", "inoculate", "irresistable",
    "jewelery", "judgement", "knowlege", "legitamate", "libary",
    "licence", "lieing", "lightening", "lollipop", "loneliness",
    "maintainance", "managable", "manoeuver", "medieveal", "milenium",
    "millenium", "millitant", "miniscule", "mischievious", "misile",
    "misspelled", "morgage", "neccessary", "neice", "nightmare",
    "nineth", "noticable", "nuisanse", "occassion", "occour", "occurance",
    "ocur", "omision", "opeining", "opponent", "oppotunity", "oppossed",
    "orignally", "oufit", "outragous", "pamflet", "paralel", "parliament",
    "particurly", "pavillion", "peice", "pelase", "persistant",
    "pharoah", "phenomenon", "philsophy", "phsychic", "pichure",
    "politican", "portait", "posession", "practically", "preceeding",
    "prefered", "pregancy", "presense", "presidnet", "prety", "priesthood",
    "priviledge", "protester", "publicly", "pumkin", "purposefully",
    "quizzes", "reccomend", "receed", "reciept", "recognise", "recomend",
    "referance", "refering", "reguardless", "relief", "religous", "remembre",
    "reminiscent", "repetition", "restaraunt", "resturant", "retriving",
    "reveiw", "rhythem", "rythm", "sacreligious", "saleman", "sandwhich",
    "satelite", "scarcely", "sceince", "secretery", "sence", "seperate",
    "sieze", "similiar", "sincerly", "siting", "skilful", "skilfull",
    "slippy", "sophmore", "speach", "spiritual", "sponser", "steriod",
    "stragedy", "strenght", "strenous", "striaght", "stuning", "substitute",
    "succeed", "successful", "succsess", "suddeness", "sufferring",
    "sugestion", "suprise", "supercede", "supose", "surley", "suround",
    "surrealism", "surrended", "surveillance", "suspect", "suspicous",
    "swiming", "symetrical", "synonomous", "tatoo", "teh", "tempermental",
    "tendancy", "therefore", "their", "thier", "through", "tommorow",
    "tournament", "tragedy", "trancendent", "transfered", "tremelo",
    "truely", "twelth", "tyranical", "ubiquitious", "unfourtunately",
    "unprecendented", "unussual", "upcomming", "vaccuum", "vegeterian",
    "vegitables", "vengance", "villian", "visability", "volcanoe",
    "whereever", "wich", "wierd", "windscreen", "yatch", "yourselfs",
];

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_code_detection() {
        let code = "fn main() {\n    println!(\"hello\");\n}";
        let cats = classify(code);
        assert!(cats.contains(&SuggestionCategory::ExplainCode));
    }

    #[test]
    fn test_code_bug_detection() {
        let code = "fn broken() {\n    // FIXME: crashes here\n    undefined();\n}";
        let cats = classify(code);
        assert!(cats.contains(&SuggestionCategory::FixCode));
    }

    #[test]
    fn test_grammar_text() {
        let text = "Their going to there own party, which is to far from the station.";
        let cats = classify(text);
        assert!(cats.contains(&SuggestionCategory::FixGrammar));
    }

    #[test]
    fn test_spelling_errors_give_spelling() {
        let text = "This definately has a misspelled word and also alot of them.";
        let cats = classify(text);
        assert!(cats.contains(&SuggestionCategory::FixSpelling));
    }

    #[test]
    fn test_email_detection() {
        let text = "Dear John,\n\nI am writing to you about our project.\n\nBest,\nAlice";
        let cats = classify(text);
        assert!(cats.contains(&SuggestionCategory::WriteEmail));
    }

    #[test]
    fn test_long_text_summarize() {
        let text = "This is a very long text that should be summarized. ".repeat(15);
        let cats = classify(&text);
        assert!(cats.contains(&SuggestionCategory::Summarize));
    }

    #[test]
    fn test_short_text_search() {
        let cats = classify("quantum computing");
        assert!(cats.contains(&SuggestionCategory::SearchWeb));
    }

    #[test]
    fn test_non_ascii_translate() {
        let cats = classify("¿Cómo estás? ¿Todo bien?");
        assert!(cats.contains(&SuggestionCategory::Translate));
    }

    #[test]
    fn test_always_ends_with_ask_about() {
        let text = "hello";
        let cats = classify(text);
        assert_eq!(cats.last(), Some(&SuggestionCategory::AskAbout));
    }

    #[test]
    fn test_max_suggestions_before_ask() {
        let text = "Bonjour le monde, you're their freind from the party.";
        let cats = classify(text);
        let before_ask = cats.len() - 1;
        assert!(before_ask <= 4, "got {} suggestions before AskAbout", before_ask);
    }

    #[test]
    fn test_short_text_no_special() {
        let cats = classify("a");
        assert_eq!(cats, vec![SuggestionCategory::AskAbout]);
    }

    #[test]
    fn test_language_detection_non_ascii() {
        let cats = classify("¿Qué tal? Me gusta mucho este programa.");
        assert!(cats.contains(&SuggestionCategory::Translate));
    }

    #[test]
    fn test_empty_text_returns_only_ask() {
        let cats = classify("");
        assert_eq!(cats, vec![SuggestionCategory::AskAbout]);
    }

    #[test]
    fn test_whitespace_text_returns_only_ask() {
        let cats = classify("   ");
        assert_eq!(cats, vec![SuggestionCategory::AskAbout]);
    }

    #[test]
    fn test_code_with_comments() {
        let code = "// TODO: implement this\nfn calculate() -> i32 {\n    42\n}";
        let cats = classify(code);
        assert!(cats.contains(&SuggestionCategory::ExplainCode));
        assert!(cats.contains(&SuggestionCategory::FixCode));
    }

    #[test]
    fn test_javascript_code() {
        let code = "function hello() {\n    console.log('world');\n}";
        let cats = classify(code);
        assert!(cats.contains(&SuggestionCategory::ExplainCode));
    }

    #[test]
    fn test_python_code() {
        let code = "def fibonacci(n):\n    if n <= 1:\n        return n\n    return fibonacci(n-1) + fibonacci(n-2)";
        let cats = classify(code);
        assert!(cats.contains(&SuggestionCategory::ExplainCode));
    }

    #[test]
    fn test_long_email_has_write_email_suggestion() {
        let text = "Dear Team,\n\nI am writing to follow up on our discussion about the project timeline.\n\nBest regards,\nJohn";
        let cats = classify(text);
        assert!(cats.contains(&SuggestionCategory::WriteEmail));
    }

    #[test]
    fn test_repeated_code_pattern_not_overly_broad() {
        // Plain text with -> should not trigger code detection
        let text = "This leads to the following result -> which is important.";
        let cats = classify(text);
        assert!(!cats.contains(&SuggestionCategory::ExplainCode));
    }
}
