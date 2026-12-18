import type { Meta, StoryObj } from "@storybook/react";
import { fn } from "@storybook/test";
import { ItemSavedplace } from ".";

const meta = {
  title: "domains/location/ItemSavedplace",
  component: ItemSavedplace,
  decorators: [
    (Story) => (
      <div className="w-[375px] px-5">
        <Story />
      </div>
    ),
  ],
  parameters: { layout: "centered" },
  args: { onEdit: fn(), onDelete: fn() },
} satisfies Meta<typeof ItemSavedplace>;

export default meta;

type Story = StoryObj<typeof meta>;

export const PlaceWithAddress: Story = {
  args: {
    name: "박지훈",
    location: "광명사거리역 7호선",
    address: "경기 광명시 오리로 지하 980",
  },
};

export const AddressOnly: Story = {
  args: {
    name: "최지수",
    location: "서울특별시 강남구 선릉로 12-17",
    address: "",
  },
};

export const Showcase: Story = {
  args: {
    name: "박지훈",
    location: "광명사거리역 7호선",
    address: "경기 광명시 오리로 지하 980",
  },
  render: () => (
    <div className="flex flex-col">
      <ItemSavedplace
        name="박지훈"
        location="광명사거리역 7호선"
        address="경기 광명시 오리로 지하 980"
        onEdit={fn()}
        onDelete={fn()}
      />
      <ItemSavedplace
        name="최지수"
        location="서울특별시 강남구 선릉로 12-17"
        address=""
        onEdit={fn()}
        onDelete={fn()}
      />
      <ItemSavedplace
        name="김성주"
        location="서울특별시 마포구 서교동"
        address=""
        onEdit={fn()}
        onDelete={fn()}
      />
    </div>
  ),
};
