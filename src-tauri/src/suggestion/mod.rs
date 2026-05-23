pub mod classifier;
pub mod commands;

use serde::Serialize;

use crate::accessibility::SelectionBounds;

// ── Suggestion types ─────────────────────────────────────────────

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum SuggestionCategory {
    FixGrammar,
    FixSpelling,
    ImproveWriting,
    WriteEmail,
    ContinueWriting,
    Summarize,
    Explain,
    Translate,
    SearchWeb,
    ExplainCode,
    FixCode,
    AskAbout,
}

impl SuggestionCategory {
    pub fn label(&self) -> &str {
        match self {
            Self::FixGrammar => "Fix grammar",
            Self::FixSpelling => "Fix spelling",
            Self::ImproveWriting => "Improve writing",
            Self::WriteEmail => "Write email",
            Self::ContinueWriting => "Continue writing",
            Self::Summarize => "Summarize",
            Self::Explain => "Explain",
            Self::Translate => "Translate",
            Self::SearchWeb => "Search web",
            Self::ExplainCode => "Explain code",
            Self::FixCode => "Fix code",
            Self::AskAbout => "Ask about this",
        }
    }

    pub fn icon(&self) -> &str {
        match self {
            Self::FixGrammar => "pencil",
            Self::FixSpelling => "sparkle",
            Self::ImproveWriting => "arrow.up",
            Self::WriteEmail => "envelope",
            Self::ContinueWriting => "text.cursor",
            Self::Summarize => "text.alignleft",
            Self::Explain => "questionmark.circle",
            Self::Translate => "globe",
            Self::SearchWeb => "magnifyingglass",
            Self::ExplainCode => "chevron.left.forwardslash.chevron.right",
            Self::FixCode => "wrench",
            Self::AskAbout => "bubble.left.and.bubble.right",
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Suggestion {
    pub category: SuggestionCategory,
    pub label: String,
    pub icon: String,
    pub prompt_template: String,
    pub is_edit_action: bool,
}

impl Suggestion {
    pub fn new(category: SuggestionCategory) -> Self {
        let prompt_template = match category {
            SuggestionCategory::FixGrammar => {
                "Fix the grammar and spelling in the following text. Return only the corrected text without explanation:\n\n".to_string()
            }
            SuggestionCategory::FixSpelling => {
                "Fix the spelling mistakes in the following text. Return only the corrected text:\n\n".to_string()
            }
            SuggestionCategory::ImproveWriting => {
                "Improve the clarity and style of the following text while preserving its meaning. Return only the improved version:\n\n".to_string()
            }
            SuggestionCategory::WriteEmail => {
                "The following is a draft or notes for an email. Rewrite it as a professional email. Return only the email:\n\n".to_string()
            }
            SuggestionCategory::ContinueWriting => {
                "Continue writing from where the following text ends, maintaining the same style and tone:\n\n".to_string()
            }
            SuggestionCategory::Summarize => {
                "Summarize the following text concisely:\n\n".to_string()
            }
            SuggestionCategory::Explain => {
                "Explain the following text in simple terms:\n\n".to_string()
            }
            SuggestionCategory::Translate => {
                "Translate the following text to English. If it is already in English, translate to Spanish. Return only the translation:\n\n".to_string()
            }
            SuggestionCategory::SearchWeb => {
                "The following text was selected. Rephrase it as a search query:\n\n".to_string()
            }
            SuggestionCategory::ExplainCode => {
                "Explain what the following code does:\n\n".to_string()
            }
            SuggestionCategory::FixCode => {
                "Fix bugs and improve the following code. Return only the corrected code:\n\n".to_string()
            }
            SuggestionCategory::AskAbout => String::new(),
        };
        let is_edit_action = matches!(
            category,
            SuggestionCategory::FixGrammar
                | SuggestionCategory::FixSpelling
                | SuggestionCategory::ImproveWriting
                | SuggestionCategory::WriteEmail
                | SuggestionCategory::ContinueWriting
                | SuggestionCategory::FixCode
        );
        Self {
            category,
            label: category.label().to_string(),
            icon: category.icon().to_string(),
            prompt_template,
            is_edit_action,
        }
    }

}

// ── Suggestion Request ───────────────────────────────────────────

#[derive(Debug, Clone)]
pub struct SuggestionRequest {
    pub pid: i32,
    pub selected_text: String,
    pub app_name: String,
    pub selection_bounds: SelectionBounds,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SuggestionResponse {
    pub suggestions: Vec<Suggestion>,
    pub popup_x: f64,
    pub popup_y: f64,
    pub selected_text: String,
}

// ── Suggestion engine ────────────────────────────────────────────

pub fn compute_suggestions(request: &SuggestionRequest, screen_size: (f64, f64)) -> SuggestionResponse {
    let categories = classifier::classify(&request.selected_text);
    let suggestions: Vec<Suggestion> = categories
        .iter()
        .map(|c| Suggestion::new(*c))
        .collect();

    let (popup_x, popup_y) = compute_popup_position(
        &request.selection_bounds,
        suggestions.len(),
        screen_size,
    );

    SuggestionResponse {
        suggestions,
        popup_x,
        popup_y,
        selected_text: request.selected_text.clone(),
    }
}

const POPUP_WIDTH: f64 = 420.0;
const CHIP_HEIGHT: f64 = 32.0;
const POPUP_PADDING: f64 = 12.0;
const POPUP_GAP: f64 = 8.0;
const SCREEN_PADDING: f64 = 12.0;

fn compute_popup_position(bounds: &SelectionBounds, chip_count: usize, screen_size: (f64, f64)) -> (f64, f64) {
    let popup_height = POPUP_PADDING * 2.0 + (chip_count as f64) * (CHIP_HEIGHT + POPUP_GAP) - POPUP_GAP;
    if popup_height <= 0.0 {
        return (SCREEN_PADDING, SCREEN_PADDING);
    }

    let popup_x = bounds.x + bounds.width / 2.0 - POPUP_WIDTH / 2.0;

    // Try above selection first
    let above_y = bounds.y - popup_height - POPUP_GAP;
    let below_y = bounds.y + bounds.height + POPUP_GAP;

    let (screen_w, screen_h) = screen_size;

    let clamped_x = popup_x.clamp(SCREEN_PADDING, screen_w - POPUP_WIDTH - SCREEN_PADDING);

    if above_y >= SCREEN_PADDING {
        (clamped_x, above_y)
    } else {
        (clamped_x, below_y.min(screen_h - popup_height - SCREEN_PADDING).max(SCREEN_PADDING))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_suggestion_labels() {
        assert_eq!(SuggestionCategory::FixGrammar.label(), "Fix grammar");
        assert_eq!(SuggestionCategory::Summarize.label(), "Summarize");
        assert_eq!(SuggestionCategory::AskAbout.label(), "Ask about this");
    }

    #[test]
    fn test_suggestion_icons() {
        assert_eq!(SuggestionCategory::SearchWeb.icon(), "magnifyingglass");
        assert_eq!(SuggestionCategory::WriteEmail.icon(), "envelope");
    }

    #[test]
    fn test_edit_actions() {
        assert!(Suggestion::new(SuggestionCategory::FixGrammar).is_edit_action);
        assert!(!Suggestion::new(SuggestionCategory::AskAbout).is_edit_action);
        assert!(!Suggestion::new(SuggestionCategory::Explain).is_edit_action);
    }

    #[test]
    fn test_prompt_templates_non_empty() {
        let categories = [
            SuggestionCategory::FixGrammar,
            SuggestionCategory::Summarize,
            SuggestionCategory::ExplainCode,
        ];
        for cat in &categories {
            let s = Suggestion::new(*cat);
            assert!(!s.prompt_template.is_empty(), "{} should have prompt", cat.label());
        }
    }

    #[test]
    fn test_compute_popup_position_above() {
        let bounds = SelectionBounds { x: 200.0, y: 500.0, width: 200.0, height: 20.0 };
        let (x, y) = compute_popup_position(&bounds, 4, (1440.0, 900.0));
        // Should be above selection (centered)
        assert!(y < 500.0 - POPUP_GAP, "y={} should be above selection", y);
        // Centered on selection: x = bounds.x + bounds.w/2 - POPUP_W/2 = 200 + 100 - 210 = 90
        assert!((x - 90.0).abs() < 1.0, "x={} should be 90", x);
    }

    #[test]
    fn test_compute_popup_position_clamped() {
        let bounds = SelectionBounds { x: -100.0, y: -100.0, width: 50.0, height: 20.0 };
        let (x, y) = compute_popup_position(&bounds, 3, (1440.0, 900.0));
        assert!(x >= SCREEN_PADDING);
        assert!(y >= SCREEN_PADDING);
    }
}
