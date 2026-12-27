import pytest
from pydantic import ValidationError

from backend.schemas.summary import SummaryResponse


@pytest.mark.parametrize(
    ("concepts", "expected"),
    [
        (["AI", "AI"], ["AI"]),
        (["Python", "python"], ["Python"]),
        ([" Mass ", "Mass"], ["Mass"]),
        (["AI", "ML", "AI"], ["AI", "ML"]),
    ],
)
def test_key_concepts_are_trimmed_and_deduplicated(concepts, expected):
    response = SummaryResponse(
        introduction="An introduction",
        key_concepts=concepts,
    )

    assert response.key_concepts == expected


@pytest.mark.parametrize("concepts", [[], ["", " "]])
def test_key_concepts_reject_empty_values(concepts):
    with pytest.raises(ValidationError):
        SummaryResponse(
            introduction="An introduction",
            key_concepts=concepts,
        )
