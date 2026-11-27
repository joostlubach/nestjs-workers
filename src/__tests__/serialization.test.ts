import MsgpackCodec from '@mosdev/msgpack-codec'
import { describe, expect, it } from 'vitest'
import { deserialize, serialize } from '../serialization'

describe("serialization", () => {

  const codec = new MsgpackCodec()

  it("should keep getters of class instances", () => {
    class Person {

      constructor(public first: string, public last: string) {}
      public get full_name() { return `${this.first} ${this.last}` }

    }

    expect(roundtrip({user: new Person("Pieter", "Klok")})).toEqual({
      user: {first: "Pieter", last: "Klok", full_name: "Pieter Klok"},
    })
  })

  it("should turn binary data into buffers", () => {
    const result = roundtrip({images: [{data: Buffer.from('png')}]})
    expect(Buffer.isBuffer(result.images[0].data)).toBe(true)
    expect(result.images[0].data.toString()).toEqual('png')
  })

  it("should encode types the codec has an extension for", () => {
    class Money {

      constructor(public cents: number) {}
      public get euros() { return this.cents / 100 }

    }

    const moneyCodec = new MsgpackCodec()
    moneyCodec.registerExtensionTypeDowngrade<Money, number>(0x01, {
      check:     it => it instanceof Money,
      downgrade: money => money.cents,
      upgrade:   cents => new Money(cents),
    })

    const result = roundtrip({price: new Money(150)}, moneyCodec)
    expect(result.price).toBeInstanceOf(Money)
    expect(result.price.cents).toEqual(150)
  })

  it("should cut cycles", () => {
    const contractor: any = {id: 'c'}
    contractor.user = {id: 'u', contractor}

    expect(roundtrip(contractor)).toEqual({id: 'c', user: {id: 'u'}})
  })

  it("should refuse functions", () => {
    expect(() => serialize({evaluate: () => null}, codec)).toThrow(TypeError)
  })

  function roundtrip(value: unknown, withCodec = codec) {
    return deserialize(structuredClone(serialize(value, withCodec)), withCodec)
  }

})
